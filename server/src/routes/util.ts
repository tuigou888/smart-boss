import type { Response } from 'express';

export const text = (value: unknown, max = 200): string =>
  typeof value === 'string' ? value.trim().slice(0, max) : '';

export const bad = (res: Response, message: string) => res.status(400).json({ error: message });

export const isIsoDate = (value: unknown): value is string =>
  typeof value === 'string' && Number.isFinite(Date.parse(value));

export const isoOrNull = (value: unknown): string | null => (isIsoDate(value) ? new Date(value).toISOString() : null);
