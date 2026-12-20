import express, { type Express } from 'express';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export function mountWebApps(app: Express) {
  const root = fileURLToPath(new URL('./public/', import.meta.url));
  for (const name of ['admin', 'dealer']) {
    const directory = path.join(root, name);
    const index = path.join(directory, 'index.html');
    if (!existsSync(index)) continue;
    app.use(`/${name}`, express.static(directory));
    app.get(`/${name}/*`, (req, res, next) => {
      if (path.extname(req.path) || !req.accepts('html')) return next();
      res.setHeader('Cache-Control', 'no-cache');
      res.sendFile(index);
    });
  }
  if (existsSync(path.join(root, 'admin/index.html'))) {
    app.get('/', (_req, res) => res.redirect('/admin/'));
  }
}
