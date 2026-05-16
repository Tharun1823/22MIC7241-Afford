
const express = require('express');
const bodyParser = require('body-parser');
const { Log, requestLogger } = require('../logging_middleware');

const app = express();
app.use(bodyParser.json());
app.use(requestLogger);

app.post('/notify', async (req, res) => {
  const { recipient, subject, message } = req.body;
  await Log('backend', 'info', 'handler', `notify route received request for recipient=${recipient} subject=${subject}`);

  if (typeof recipient !== 'string' || recipient.trim().length === 0) {
    await Log('backend', 'error', 'handler', 'notify route missing or invalid recipient');
    return res.status(400).json({ error: 'recipient is required and must be a string' });
  }

  if (typeof subject !== 'string' || subject.trim().length === 0) {
    await Log('backend', 'warn', 'handler', 'notify route missing subject, using fallback placeholder');
  }

  if (typeof message !== 'string' || message.trim().length === 0) {
    await Log('backend', 'error', 'handler', 'notify route missing or invalid message body');
    return res.status(400).json({ error: 'message is required and must be a string' });
  }

  await Log('backend', 'debug', 'handler', `notification payload validated for ${recipient}, message length=${message.length}`);
  await Log('backend', 'info', 'service', `notification queued for ${recipient} subject=${subject}`);

  res.status(200).json({ status: 'queued', recipient, subject });
});

app.use(async (err, req, res, next) => {
  await Log('backend', 'fatal', 'handler', `unexpected server error on ${req.method} ${req.originalUrl}: ${err.message}`);
  res.status(500).json({ error: 'internal server error' });
});

app.listen(4000, async () => {
  await Log('backend', 'info', 'service', 'notification backend listening on port 4000');
});
