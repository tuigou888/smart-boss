package com.smartboss.wake

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.Service
import android.content.Intent
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.speech.RecognitionListener
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer
import android.speech.tts.TextToSpeech
import android.util.Log
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.util.Locale

/**
 * Keeps listening for the wake word "管家" while the screen is off, forwards the
 * following sentence to the server, and speaks reminders out loud.
 *
 * Android throttles long-running SpeechRecognizer sessions, so for production
 * swap the wake-word detection for an on-device hotword engine such as Porcupine
 * and keep this service only for command capture and speech output.
 */
class WakeService : Service() {

    private val main = Handler(Looper.getMainLooper())
    private var recognizer: SpeechRecognizer? = null
    private var tts: TextToSpeech? = null
    private var awaitingCommand = false
    private var running = false
    private var token = ""
    private var baseUrl = ""

    private val poller = object : Runnable {
        override fun run() {
            if (!running) return
            pollReminders()
            main.postDelayed(this, POLL_INTERVAL_MS)
        }
    }

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onCreate() {
        super.onCreate()
        startForeground(NOTIFICATION_ID, buildNotification())
        tts = TextToSpeech(this) { status ->
            if (status == TextToSpeech.SUCCESS) tts?.language = Locale.SIMPLIFIED_CHINESE
        }
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        token = intent?.getStringExtra(EXTRA_TOKEN) ?: token
        baseUrl = intent?.getStringExtra(EXTRA_BASE_URL) ?: baseUrl
        if (token.isEmpty() || baseUrl.isEmpty()) {
            stopSelf()
            return START_NOT_STICKY
        }
        if (!running) {
            running = true
            main.post { startListening() }
            main.postDelayed(poller, POLL_INTERVAL_MS)
        }
        return START_STICKY
    }

    override fun onDestroy() {
        running = false
        main.removeCallbacks(poller)
        recognizer?.destroy()
        recognizer = null
        tts?.shutdown()
        super.onDestroy()
    }

    private fun startListening() {
        if (!SpeechRecognizer.isRecognitionAvailable(this)) {
            Log.w(TAG, "speech recognition unavailable on this device")
            return
        }
        recognizer?.destroy()
        val speech = SpeechRecognizer.createSpeechRecognizer(this)
        speech.setRecognitionListener(listener)
        val intent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
            putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
            putExtra(RecognizerIntent.EXTRA_LANGUAGE, "zh-CN")
            putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, false)
            putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1)
        }
        speech.startListening(intent)
        recognizer = speech
    }

    private val listener = object : RecognitionListener {
        override fun onResults(results: android.os.Bundle?) {
            val text = results
                ?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)
                ?.firstOrNull()
                .orEmpty()
            handleTranscript(text)
        }

        override fun onError(error: Int) {
            if (running) main.postDelayed({ startListening() }, RESTART_DELAY_MS)
        }

        override fun onPartialResults(partialResults: android.os.Bundle?) = Unit
        override fun onReadyForSpeech(params: android.os.Bundle?) = Unit
        override fun onBeginningOfSpeech() = Unit
        override fun onRmsChanged(rmsdB: Float) = Unit
        override fun onBufferReceived(buffer: ByteArray?) = Unit
        override fun onEndOfSpeech() = Unit
        override fun onEvent(eventType: Int, params: android.os.Bundle?) = Unit
    }

    private fun handleTranscript(text: String) {
        if (text.isBlank()) {
            restart()
            return
        }
        if (!awaitingCommand) {
            val wake = text.indexOf(WAKE_WORD)
            if (wake < 0) {
                restart()
                return
            }
            val trailing = text.substring(wake + WAKE_WORD.length).trim()
            if (trailing.isNotEmpty()) {
                sendCommand(trailing)
            } else {
                awaitingCommand = true
                speak("我在，说吧。")
                restart()
            }
            return
        }
        awaitingCommand = false
        sendCommand(text)
    }

    private fun restart() {
        if (running) main.postDelayed({ startListening() }, RESTART_DELAY_MS)
    }

    private fun sendCommand(text: String) {
        Thread {
            val reply = request("POST", "/api/voice/command", JSONObject().put("text", text))
                ?.optString("reply")
                .orEmpty()
            main.post {
                if (reply.isNotEmpty()) speak(reply)
                restart()
            }
        }.start()
    }

    private fun pollReminders() {
        Thread {
            val items = request("GET", "/api/companion/poll", null)
                ?.optJSONArray("items")
                ?: return@Thread
            if (items.length() == 0) return@Thread

            val reminderIds = mutableListOf<String>()
            val nudgeIds = mutableListOf<String>()
            for (i in 0 until items.length()) {
                val item = items.getJSONObject(i)
                speak(item.optString("text"))
                if (item.optString("kind") == "reminder") reminderIds.add(item.getString("id"))
                else nudgeIds.add(item.getString("id"))
            }
            request("POST", "/api/companion/ack", JSONObject().put("reminderIds", reminderIds).put("nudgeIds", nudgeIds))
        }.start()
    }

    private fun speak(text: String) {
        tts?.speak(text, TextToSpeech.QUEUE_ADD, null, null)
    }

    private fun request(method: String, path: String, body: JSONObject?): JSONObject? = try {
        val connection = (URL("$baseUrl$path").openConnection() as HttpURLConnection).apply {
            requestMethod = method
            setRequestProperty("Authorization", "Bearer $token")
            setRequestProperty("Content-Type", "application/json")
            connectTimeout = 15_000
            readTimeout = 45_000
            if (body != null) {
                doOutput = true
                outputStream.write(body.toString().toByteArray())
            }
        }
        val stream = if (connection.responseCode < 400) connection.inputStream else connection.errorStream
        val text = stream.bufferedReader().readText()
        connection.disconnect()
        if (text.isBlank()) null else JSONObject(text)
    } catch (error: Exception) {
        Log.w(TAG, "$method $path failed", error)
        null
    }

    private fun buildNotification(): Notification {
        val manager = getSystemService(NotificationManager::class.java)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            manager.createNotificationChannel(
                NotificationChannel(CHANNEL_ID, "管家唤醒", NotificationManager.IMPORTANCE_LOW),
            )
        }
        val builder = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            Notification.Builder(this, CHANNEL_ID)
        } else {
            @Suppress("DEPRECATION")
            Notification.Builder(this)
        }
        return builder
            .setContentTitle("管家正在待命")
            .setContentText("喊「管家」就能吩咐我")
            .setSmallIcon(android.R.drawable.ic_btn_speak_now)
            .build()
    }

    companion object {
        const val EXTRA_TOKEN = "token"
        const val EXTRA_BASE_URL = "baseUrl"
        private const val CHANNEL_ID = "smartboss_wake"
        private const val NOTIFICATION_ID = 1001
        private const val WAKE_WORD = "管家"
        private const val POLL_INTERVAL_MS = 30_000L
        private const val RESTART_DELAY_MS = 800L
        private const val TAG = "WakeService"
    }
}
