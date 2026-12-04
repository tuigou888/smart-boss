import { Router } from 'express';
import { hashPassword, requireAuth, signToken, verifyPassword } from '../auth.js';
import { get, now, run, uid } from '../db.js';
import { acceptInvites } from '../service.js';
import { bad, text } from './util.js';

export const authRouter = Router();

const publicUser = (u: any) => ({ id: u.id, email: u.email, name: u.name });

authRouter.post('/register', (req, res) => {
  const email = text(req.body?.email, 120).toLowerCase();
  const name = text(req.body?.name, 40);
  const password = typeof req.body?.password === 'string' ? req.body.password : '';

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return bad(res, '邮箱格式不正确');
  if (name.length < 1) return bad(res, '请填写姓名');
  if (password.length < 6) return bad(res, '密码至少 6 位');
  if (get('SELECT id FROM users WHERE email = ?', email)) return bad(res, '该邮箱已注册');

  const id = uid();
  run('INSERT INTO users (id, email, name, password_hash, created_at) VALUES (?,?,?,?,?)', id, email, name, hashPassword(password), now());
  acceptInvites(email, id);
  const user = { id, email, name };
  res.status(201).json({ token: signToken(user), user });
});

authRouter.post('/login', (req, res) => {
  const email = text(req.body?.email, 120).toLowerCase();
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  const user = get('SELECT * FROM users WHERE email = ?', email);
  if (!user || !verifyPassword(password, user.password_hash)) return res.status(401).json({ error: '邮箱或密码不对' });
  res.json({ token: signToken(user), user: publicUser(user) });
});

authRouter.get('/me', requireAuth, (req, res) => {
  res.json({ user: req.user });
});
