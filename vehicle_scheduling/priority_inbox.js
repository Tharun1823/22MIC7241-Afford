const http = require('http');
const { Log } = require('../logging_middleware');

const NOTIFICATIONS_URL = 'http://4.224.186.213/evaluation-service/notifications';

const WEIGHT = {
  Placement: 3,
  Result: 2,
  Event: 1,
};

function fetchJson(url) {
  return new Promise((resolve, reject) => {
    const req = http.get(url, (res) => {
      let body = '';
      const token = process.env.API_TOKEN || process.env.ACCESS_TOKEN || process.env.LOG_API_TOKEN;

      if (token) {
        req.setHeader('Authorization', `Bearer ${token}`);
      }

      res.on('data', (chunk) => {
        body += chunk;
      });

      res.on('end', () => {
        try {
          const parsed = JSON.parse(body);
          if (res.statusCode !== 200) {
            return reject(new Error(`HTTP ${res.statusCode} from ${url}: ${JSON.stringify(parsed)}`));
          }
          resolve(parsed);
        } catch (error) {
          reject(error);
        }
      });
    });

    req.on('error', reject);
  });
}

class MinHeap {
  constructor() {
    this.items = [];
  }

  size() {
    return this.items.length;
  }

  peek() {
    return this.items[0];
  }

  push(item) {
    this.items.push(item);
    this._bubbleUp();
  }

  pop() {
    const top = this.items[0];
    const last = this.items.pop();
    if (this.items.length > 0) {
      this.items[0] = last;
      this._bubbleDown();
    }
    return top;
  }

  _bubbleUp() {
    let index = this.items.length - 1;
    while (index > 0) {
      const parentIndex = Math.floor((index - 1) / 2);
      if (this.items[parentIndex].score <= this.items[index].score) {
        break;
      }
      [this.items[parentIndex], this.items[index]] = [this.items[index], this.items[parentIndex]];
      index = parentIndex;
    }
  }

  _bubbleDown() {
    let index = 0;
    const length = this.items.length;

    while (true) {
      const left = 2 * index + 1;
      const right = left + 1;
      let smallest = index;

      if (left < length && this.items[left].score < this.items[smallest].score) {
        smallest = left;
      }
      if (right < length && this.items[right].score < this.items[smallest].score) {
        smallest = right;
      }
      if (smallest === index) break;
      [this.items[index], this.items[smallest]] = [this.items[smallest], this.items[index]];
      index = smallest;
    }
  }
}

function computeScore(notification) {
  const weight = WEIGHT[notification.Type] || 0;
  const timestamp = Date.parse(notification.Timestamp);
  return weight * 1_000_000_000 + timestamp;
}

async function buildTopNotifications(limit = 10) {
  await Log('backend', 'info', 'service', 'fetching notifications for priority inbox');

  const response = await fetchJson(NOTIFICATIONS_URL);
  const items = Array.isArray(response.notifications) ? response.notifications : [];
  const topHeap = new MinHeap();

  for (const item of items) {
    if (!item || !item.ID || !item.Type || !item.Timestamp) continue;
    const score = computeScore(item);
    const entry = { ...item, score, timestampMs: Date.parse(item.Timestamp) };

    if (topHeap.size() < limit) {
      topHeap.push(entry);
    } else if (score > topHeap.peek().score) {
      topHeap.pop();
      topHeap.push(entry);
    }
  }

  const top10 = [];
  while (topHeap.size() > 0) {
    top10.push(topHeap.pop());
  }

  return top10.sort((a, b) => b.score - a.score);
}

async function run() {
  try {
    const topNotifications = await buildTopNotifications(10);
    await Log('backend', 'info', 'service', `computed top ${topNotifications.length} priority notifications`);
    console.log(JSON.stringify(topNotifications, null, 2));
  } catch (error) {
    await Log('backend', 'fatal', 'service', `priority inbox computation failed: ${error.message}`);
    console.error(error.message);
    process.exit(1);
  }
}

if (require.main === module) {
  run();
}
