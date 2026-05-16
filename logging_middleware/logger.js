const http = require('http');
const https = require('https');
const { URL } = require('url');

const LOG_ENDPOINT = 'http://4.224.186.213/evaluation-service/logs';
const ALLOWED_STACKS = ['backend', 'frontend'];
const ALLOWED_LEVELS = ['debug', 'info', 'warn', 'error', 'fatal'];
const ALLOWED_PACKAGES = [
  'cache',
  'controller',
  'cron_job',
  'db',
  'domain',
  'handler',
  'repository',
  'route',
  'service',
  'auth',
  'config',
  'middleware',
  'utils',
  'api',
  'component',
  'hook',
  'page',
  'state',
  'style',
];

function validateValue(name, value, allowedValues) {
  if (typeof value !== 'string' || value !== value.toLowerCase()) {
    throw new Error(`${name} must be a lowercase string.`);
  }

  if (!allowedValues.includes(value)) {
    throw new Error(`${name} must be one of: ${allowedValues.join(', ')}`);
  }
}

function validatePayload(stack, level, packageName, message) {
  validateValue('stack', stack, ALLOWED_STACKS);
  validateValue('level', level, ALLOWED_LEVELS);
  validateValue('package', packageName, ALLOWED_PACKAGES);

  if (typeof message !== 'string' || message.trim().length === 0) {
    throw new Error('message must be a non-empty string.');
  }
}

function getAuthHeaders() {
  const token = process.env.LOG_API_TOKEN || process.env.LOG_API_KEY;
  const headers = {
    'Content-Type': 'application/json',
  };

  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  return headers;
}

function postJson(url, payload, headers) {
  const parsed = new URL(url);
  const client = parsed.protocol === 'https:' ? https : http;
  const body = JSON.stringify(payload);

  return new Promise((resolve, reject) => {
    const request = client.request(
      {
        protocol: parsed.protocol,
        hostname: parsed.hostname,
        port: parsed.port || (parsed.protocol === 'https:' ? 443 : 80),
        path: `${parsed.pathname}${parsed.search}`,
        method: 'POST',
        headers: {
          ...headers,
          'Content-Length': Buffer.byteLength(body),
        },
      },
      (response) => {
        let data = '';

        response.on('data', (chunk) => {
          data += chunk;
        });

        response.on('end', () => {
          if (response.statusCode !== 200) {
            return reject(new Error(`Log API responded with status ${response.statusCode}: ${data}`));
          }

          try {
            const parsedBody = JSON.parse(data || '{}');
            resolve(parsedBody);
          } catch (error) {
            reject(new Error(`Failed to parse log response: ${error.message}`));
          }
        });
      }
    );

    request.on('error', reject);
    request.write(body);
    request.end();
  });
}

async function Log(stack, level, packageName, message) {
  try {
    validatePayload(stack, level, packageName, message);
    const payload = {
      stack,
      level,
      package: packageName,
      message,
    };

    const response = await postJson(LOG_ENDPOINT, payload, getAuthHeaders());
    console.debug(`Log sent: ${stack}/${level}/${packageName} - ${message}`);
    return response;
  } catch (error) {
    console.error(`Logging failed: ${error.message}`);
    return { error: error.message };
  }
}

module.exports = {
  Log,
};
