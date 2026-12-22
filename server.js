require('dotenv').config();
const express = require('express');
const cookieParser = require('cookie-parser');
const cors = require('cors');
const path = require('path');
const { RateLimiterMemory } = require('rate-limiter-flexible');
const { initDb } = require('./database');

const app = express();
const PORT = process.env.PORT || 3000;

// Rate limiters
const loginLimiter = new RateLimiterMemory({ points: 5, duration: 300 });
const validateLimiter = new RateLimiterMemory({ points: 30, duration: 60 });

app.use(cors());
app.use(express.json({ limit: '12mb' }));
app.use(cookieParser());
app.use(express.static(path.join(__dirname, 'public')));

// Rate limit middleware
app.use('/api/auth/login', async (req, res, next) => {
  try {
    const ip = req.headers['x-forwarded-for'] || req.socket.remoteAddress;
    await loginLimiter.consume(ip);
    next();
  } catch {
    res.status(429).json({ error: 'Too many login attempts. Try again in 5 minutes.' });
  }
});

app.use('/api/validate', async (req, res, next) => {
  try {
    const ip = req.headers['x-forwarded-for'] || req.socket.remoteAddress;
    await validateLimiter.consume(ip);
    next();
  } catch {
    res.status(429).json({ error: 'Rate limited' });
  }
});

// Routes
app.use('/api/auth', require('./routes/auth'));
app.use('/api/keys', require('./routes/keys'));
app.use('/api/lua', require('./routes/lua'));
app.use('/api', require('./routes/validate'));

// SPA fallback
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

// Initialize database then start server
initDb().then(() => {
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`\n  ARABICCA Dashboard running on http://localhost:${PORT}\n`);
  });
}).catch(err => {
  console.error('Failed to initialize database:', err);
  process.exit(1);
});
