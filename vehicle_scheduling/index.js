const http = require('http');
const { Log } = require('../logging_middleware');

const DEPOTS_URL = 'http://4.224.186.213/evaluation-service/depots';
const VEHICLES_URL = 'http://4.224.186.213/evaluation-service/vehicles';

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
          reject(new Error(`Invalid JSON from ${url}: ${error.message}`));
        }
      });
    });

    req.on('error', reject);
  });
}

function normalizeTasks(rawTasks) {
  if (!Array.isArray(rawTasks)) {
    return [];
  }

  return rawTasks
    .filter((item) => item && typeof item.TaskID === 'string')
    .map((item) => ({
      id: item.TaskID,
      duration: Number(item.Duration) || 0,
      impact: Number(item.Impact) || 0,
    }))
    .filter((task) => task.duration > 0 && task.impact > 0);
}

function solveKnapsack(tasks, capacity) {
  const dp = Array.from({ length: capacity + 1 }, () => ({ impact: 0, taskIds: [] }));

  for (let i = 0; i < tasks.length; i += 1) {
    const task = tasks[i];
    for (let w = capacity; w >= task.duration; w -= 1) {
      const candidateValue = dp[w - task.duration].impact + task.impact;
      if (candidateValue > dp[w].impact) {
        dp[w] = {
          impact: candidateValue,
          taskIds: dp[w - task.duration].taskIds.concat(task.id),
        };
      }
    }
  }

  let best = dp[0];
  for (let w = 1; w <= capacity; w += 1) {
    if (dp[w].impact > best.impact) {
      best = dp[w];
    }
  }

  return best;
}

async function selectTasksForDepot(depotId) {
  await Log('backend', 'info', 'service', `starting task selection for depot ${depotId}`);

  const depotsResponse = await fetchJson(DEPOTS_URL);
  const vehiclesResponse = await fetchJson(VEHICLES_URL);

  const depots = Array.isArray(depotsResponse.depots) ? depotsResponse.depots : [];
  const depot = depots.find((item) => item.ID === Number(depotId));
  if (!depot) {
    await Log('backend', 'error', 'service', `depot ${depotId} not found in depot data`);
    throw new Error(`Depot ID ${depotId} not found`);
  }

  const tasks = normalizeTasks(vehiclesResponse.vehicles || vehiclesResponse[' vehicles']);
  await Log('backend', 'debug', 'service', `loaded ${tasks.length} tasks for depot ${depotId}`);

  const solution = solveKnapsack(tasks, depot.MechanicHours);
  await Log(
    'backend',
    'info',
    'service',
    `selected ${solution.taskIds.length} tasks for depot ${depotId} with total impact ${solution.impact} and budget ${depot.MechanicHours}`
  );

  return {
    depotId: depot.ID,
    mechanicHours: depot.MechanicHours,
    selectedTaskCount: solution.taskIds.length,
    totalImpact: solution.impact,
    selectedTaskIds: solution.taskIds,
  };
}

async function run() {
  const depotId = process.argv[2] || '1';

  try {
    const result = await selectTasksForDepot(depotId);
    await Log('backend', 'info', 'service', `task selection completed for depot ${depotId}`);
    console.log(JSON.stringify(result, null, 2));
  } catch (error) {
    await Log('backend', 'fatal', 'service', `task selection failed for depot ${depotId}: ${error.message}`);
    console.error(error.message);
    process.exit(1);
  }
}

if (require.main === module) {
  run();
}
