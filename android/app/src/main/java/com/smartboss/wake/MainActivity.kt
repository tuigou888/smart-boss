package com.smartboss.wake

import android.Manifest
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import android.os.Bundle
import android.widget.Button
import android.widget.EditText
import android.widget.LinearLayout
import android.widget.TextView
import android.app.Activity
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.Executors

class MainActivity : Activity() {

    private val prefs by lazy { getSharedPreferences("smartboss", MODE_PRIVATE) }
    private val io = Executors.newSingleThreadExecutor()
    private lateinit var status: TextView

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            requestPermissions(
                arrayOf(Manifest.permission.RECORD_AUDIO, Manifest.permission.POST_NOTIFICATIONS),
                1,
            )
        } else {
            requestPermissions(arrayOf(Manifest.permission.RECORD_AUDIO), 1)
        }

        val serverInput = EditText(this).apply {
            hint = "服务地址，例如 http://192.168.1.10:8787"
            setText(prefs.getString("baseUrl", "http://10.0.2.2:8787"))
        }
        val emailInput = EditText(this).apply { hint = "邮箱" }
        val passwordInput = EditText(this).apply { hint = "密码" }
        val loginButton = Button(this).apply { text = "登录并开启息屏唤醒" }
        val stopButton = Button(this).apply { text = "停止唤醒" }
        status = TextView(this).apply { text = "登录后，息屏时喊「管家」就能吩咐我。" }

        loginButton.setOnClickListener {
            val baseUrl = serverInput.text.toString().trim().trimEnd('/')
            prefs.edit().putString("baseUrl", baseUrl).apply()
            login(baseUrl, emailInput.text.toString().trim(), passwordInput.text.toString())
        }
        stopButton.setOnClickListener {
            stopService(Intent(this, WakeService::class.java))
            status.text = "已停止唤醒"
        }

        setContentView(
            LinearLayout(this).apply {
                orientation = LinearLayout.VERTICAL
                setPadding(48, 96, 48, 48)
                addView(serverInput)
                addView(emailInput)
                addView(passwordInput)
                addView(loginButton)
                addView(stopButton)
                addView(status)
            },
        )
    }

    private fun login(baseUrl: String, email: String, password: String) {
        status.text = "登录中…"
        io.execute {
            val token = try {
                val connection = (URL("$baseUrl/api/auth/login").openConnection() as HttpURLConnection).apply {
                    requestMethod = "POST"
                    setRequestProperty("Content-Type", "application/json")
                    doOutput = true
                    outputStream.write(JSONObject().put("email", email).put("password", password).toString().toByteArray())
                }
                val body = connection.inputStream.bufferedReader().readText()
                connection.disconnect()
                JSONObject(body).getString("token")
            } catch (error: Exception) {
                null
            }

            runOnUiThread {
                if (token == null) {
                    status.text = "登录失败，检查地址和账号"
                    return@runOnUiThread
                }
                prefs.edit().putString("token", token).apply()
                startForegroundService(
                    Intent(this, WakeService::class.java)
                        .putExtra(WakeService.EXTRA_TOKEN, token)
                        .putExtra(WakeService.EXTRA_BASE_URL, baseUrl),
                )
                status.text = "管家已待命，息屏也能唤醒。"
            }
        }
    }

    override fun onRequestPermissionsResult(requestCode: Int, permissions: Array<out String>, grantResults: IntArray) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults)
        if (grantResults.isNotEmpty() && grantResults[0] != PackageManager.PERMISSION_GRANTED) {
            status.text = "需要麦克风权限才能唤醒"
        }
    }
}
