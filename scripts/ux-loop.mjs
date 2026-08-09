import { existsSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { chromium } from 'playwright';
import { preview } from 'vite';

const outputDirectory = path.resolve('work', 'ux-loop');
const localChromePath = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const externalUrl = process.env.PROTOTYPE_URL;
const offlineMap = process.env.UX_LOOP_OFFLINE_MAP === 'true';
const previewPort = Number(process.env.UX_LOOP_PORT ?? 4181);
const baseUrl = externalUrl ?? `http://127.0.0.1:${previewPort}`;

const scenarioResults = [];
let previewServer;

function isVisible(element) {
  if (!(element instanceof HTMLElement)) return false;
  const style = getComputedStyle(element);
  const rect = element.getBoundingClientRect();
  return style.visibility !== 'hidden' && style.display !== 'none' && rect.width > 0 && rect.height > 0;
}

async function auditPage(page, overlapPairs = []) {
  return page.evaluate(
    ({ pairs }) => {
      const visible = (element) => {
        if (!(element instanceof HTMLElement)) return false;
        const style = getComputedStyle(element);
        const rect = element.getBoundingClientRect();
        return style.visibility !== 'hidden' && style.display !== 'none' && rect.width > 0 && rect.height > 0;
      };

      const interactive = [...document.querySelectorAll('button, a[href], input, select')]
        .filter(visible)
        .filter((element) => !element.closest('.map-attribution'));
      const unnamedControls = interactive
        .filter((element) => {
          const label =
            element.getAttribute('aria-label') ||
            element.getAttribute('title') ||
            element.textContent?.trim() ||
            (element instanceof HTMLInputElement && element.labels?.length ? element.labels[0].textContent?.trim() : '');
          return !label;
        })
        .map((element) => element.outerHTML.slice(0, 120));

      const smallTargets = interactive
        .map((element) => {
          const rect = element.getBoundingClientRect();
          return {
            label: element.getAttribute('aria-label') || element.getAttribute('title') || element.textContent?.trim() || element.tagName,
            width: Math.round(rect.width),
            height: Math.round(rect.height),
          };
        })
        .filter((target) => target.width < 28 || target.height < 28);

      const textSelectors = 'button, label, h1, h2, h3, strong, small, .data-chip, .city-chip';
      const clippedText = [...document.querySelectorAll(textSelectors)]
        .filter(visible)
        .filter((element) => {
          const style = getComputedStyle(element);
          const intentionallyClipped = style.textOverflow === 'ellipsis' || style.overflowX === 'hidden' || style.overflowX === 'clip';
          return element.scrollWidth > element.clientWidth + 2 && !intentionallyClipped;
        })
        .map((element) => element.textContent?.trim().slice(0, 60));

      const overlaps = pairs.filter(([firstSelector, secondSelector]) => {
        const first = document.querySelector(firstSelector)?.getBoundingClientRect();
        const second = document.querySelector(secondSelector)?.getBoundingClientRect();
        if (!first || !second || first.width === 0 || second.width === 0) return false;
        return !(
          first.right <= second.left ||
          second.right <= first.left ||
          first.bottom <= second.top ||
          second.bottom <= first.top
        );
      });

      return {
        horizontalOverflow: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
        unnamedControls,
        smallTargets,
        clippedText,
        overlaps,
      };
    },
    { pairs: overlapPairs },
  );
}

async function openReadyPage(browser, viewport) {
  const context = await browser.newContext({ viewport, acceptDownloads: true });
  const page = await context.newPage();
  if (offlineMap) {
    await page.route(/tiles\.openfreemap\.org|tile\.openstreetmap\.org/, (route) => route.abort());
  }
  const consoleErrors = [];
  page.on('console', (message) => {
    if (message.type() === 'error') {
      const resourceUrl = message.location().url || '';
      const isHandledMapResource = /tiles\.openfreemap\.org|tile\.openstreetmap\.org/.test(resourceUrl);
      if (!isHandledMapResource) consoleErrors.push(message.text());
    }
  });
  page.on('pageerror', (error) => consoleErrors.push(error.message));
  let navigationError;
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    try {
      await page.goto(baseUrl, { waitUntil: 'domcontentloaded', timeout: 45_000 });
      navigationError = undefined;
      break;
    } catch (error) {
      navigationError = error;
      if (attempt < 3) await page.waitForTimeout(attempt * 1_500);
    }
  }
  if (navigationError) throw navigationError;
  await page.locator('.maplibregl-canvas').waitFor({ state: 'visible', timeout: 20_000 });
  let mapStatus = await Promise.race([
    page.locator('.map-loading').waitFor({ state: 'hidden', timeout: 30_000 }).then(() => 'ready'),
    page.locator('.map-loading.map-error').waitFor({ state: 'visible', timeout: 30_000 }).then(() => 'degraded'),
  ]);
  await page.waitForTimeout(900);
  if (await page.locator('.map-surface.is-degraded').isVisible().catch(() => false)) mapStatus = 'degraded';
  return { context, page, consoleErrors, mapStatus };
}

async function runScenario(browser, definition, execute) {
  const startedAt = performance.now();
  let taskStartedAt;
  let actions = 0;
  let context;
  let page;
  let mapStatus = 'unknown';
  let consoleErrors = [];
  const observations = [];
  const act = async (label, action) => {
    const actionStartedAt = performance.now();
    await action();
    actions += 1;
    observations.push({ label, durationMs: Math.round(performance.now() - actionStartedAt) });
  };

  try {
    ({ context, page, consoleErrors, mapStatus } = await openReadyPage(browser, definition.viewport));
    taskStartedAt = performance.now();
    const evidence = await execute({ page, act });
    const audit = await auditPage(page, definition.overlapPairs);
    const screenshot = path.join(outputDirectory, `${definition.id}.png`);
    await page.screenshot({ path: screenshot });
    const criticalCount = consoleErrors.length + audit.overlaps.length + Number(audit.horizontalOverflow);
    const warningCount = audit.unnamedControls.length + audit.clippedText.length + audit.smallTargets.length;
    const score = Math.max(0, 100 - criticalCount * 20 - Math.min(30, warningCount * 2));
    scenarioResults.push({
      id: definition.id,
      persona: definition.persona,
      task: definition.task,
      success: true,
      actions,
      setupDurationMs: Math.round(taskStartedAt - startedAt),
      durationMs: Math.round(performance.now() - taskStartedAt),
      totalDurationMs: Math.round(performance.now() - startedAt),
      score,
      evidence,
      environment: { mapStatus },
      audit,
      consoleErrors,
      observations,
      screenshot,
    });
  } catch (error) {
    if (page) await page.screenshot({ path: path.join(outputDirectory, `${definition.id}-failed.png`) }).catch(() => {});
    scenarioResults.push({
      id: definition.id,
      persona: definition.persona,
      task: definition.task,
      success: false,
      actions,
      setupDurationMs: taskStartedAt ? Math.round(taskStartedAt - startedAt) : Math.round(performance.now() - startedAt),
      durationMs: taskStartedAt ? Math.round(performance.now() - taskStartedAt) : 0,
      totalDurationMs: Math.round(performance.now() - startedAt),
      score: 0,
      error: error instanceof Error ? error.message : String(error),
      environment: { mapStatus },
      consoleErrors,
      observations,
    });
  } finally {
    if (context) await context.close();
  }
}

function buildFeedback(results) {
  const feedback = [];
  for (const result of results) {
    if (!result.success) {
      feedback.push({ severity: 'critical', scenario: result.id, message: `任务未完成：${result.error}` });
      continue;
    }
    if (result.consoleErrors.length > 0) {
      feedback.push({ severity: 'critical', scenario: result.id, message: `出现 ${result.consoleErrors.length} 个浏览器错误。` });
    }
    if (result.audit.horizontalOverflow) {
      feedback.push({ severity: 'critical', scenario: result.id, message: '页面存在横向溢出。' });
    }
    if (result.audit.overlaps.length > 0) {
      feedback.push({ severity: 'critical', scenario: result.id, message: `关键界面发生 ${result.audit.overlaps.length} 处遮挡。` });
    }
    if (result.audit.smallTargets.length > 0) {
      feedback.push({ severity: 'warning', scenario: result.id, message: `${result.audit.smallTargets.length} 个可见控件小于 28px 触控基线。` });
    }
    if (result.audit.unnamedControls.length > 0) {
      feedback.push({ severity: 'warning', scenario: result.id, message: `${result.audit.unnamedControls.length} 个控件缺少可访问名称。` });
    }
    if (result.audit.clippedText.length > 0) {
      feedback.push({ severity: 'warning', scenario: result.id, message: `${result.audit.clippedText.length} 处文本发生非预期裁切。` });
    }
    if (result.environment?.mapStatus === 'degraded') {
      feedback.push({ severity: offlineMap ? 'info' : 'warning', scenario: result.id, message: offlineMap ? 'CI 使用本地深圳底图兜底，区域点位与任务流程仍可验证。' : '外部底图不可用，任务在降级界面中完成。' });
    }
    if (result.durationMs > 12_000) {
      feedback.push({ severity: 'warning', scenario: result.id, message: `任务耗时 ${result.durationMs}ms，超过模拟基线。` });
    }
  }
  if (feedback.length === 0) {
    feedback.push({ severity: 'pass', scenario: 'all', message: '三个核心角色任务均通过，未发现关键遮挡、横向溢出或浏览器错误。' });
  }
  return feedback;
}

function markdownReport(report) {
  const scenarioRows = report.scenarios.map((scenario) =>
    `| ${scenario.persona} | ${scenario.task} | ${scenario.success ? '通过' : '失败'} | ${scenario.actions} | ${scenario.durationMs}ms | ${scenario.score} |`,
  );
  const feedbackRows = report.feedback.map((item) => `- **${item.severity} / ${item.scenario}**：${item.message}`);
  return `# 用户模拟与改进循环报告

生成时间：${report.generatedAt}

目标地址：${report.baseUrl}

> 本报告是自动化角色任务和界面启发式检查，不等同于真实用户访谈、可用性实验或政府采购验收。

## 本轮结论

- 任务完成率：${report.summary.completed}/${report.summary.total}
- 平均体验分：${report.summary.averageScore}/100
- 关键问题：${report.summary.criticalIssues}
- 警告问题：${report.summary.warnings}
- 循环结论：${report.summary.verdict}

## 角色任务

| 模拟角色 | 核心任务 | 结果 | 动作数 | 耗时 | 启发式得分 |
| --- | --- | ---: | ---: | ---: | ---: |
${scenarioRows.join('\n')}

## 模拟反馈

${feedbackRows.join('\n')}

## 改进规则

1. 先修复任务失败、浏览器错误、横向溢出和关键遮挡。
2. 再处理触控目标、可访问名称和非预期文本裁切。
3. 每次界面改动后重新运行 \`npm run ux:loop\`，对比报告和截图。
4. 自动化结果稳定后，再安排真实租房用户和政务人员访谈。
`;
}

await mkdir(outputDirectory, { recursive: true });

try {
  if (!externalUrl) {
    previewServer = await preview({
      logLevel: 'warn',
      preview: { host: '127.0.0.1', port: previewPort, strictPort: true },
    });
  }

  const launchOptions = { headless: true };
  const configuredChrome = process.env.PLAYWRIGHT_CHROME_PATH;
  if (configuredChrome) launchOptions.executablePath = configuredChrome;
  else if (existsSync(localChromePath)) launchOptions.executablePath = localChromePath;
  const browser = await chromium.launch(launchOptions);

  try {
    await runScenario(
      browser,
      {
        id: 'renter-desktop',
        persona: '首次租房者',
        task: '设置工作地与通勤约束，定位并收藏首选区域',
        viewport: { width: 1440, height: 900 },
        overlapPairs: [
          ['.topbar', '.workspace'],
          ['.prototype-note', '.maplibregl-ctrl-top-right'],
          ['.map-legend', '.map-attribution'],
        ],
      },
      async ({ page, act }) => {
        await act('选择福田中心区', () => page.locator('.destination-row select').selectOption('futian-cbd'));
        await act('切换骑行接驳', () => page.getByRole('button', { name: '骑行' }).click());
        await act('限制通勤为60分钟', () => page.getByRole('button', { name: '60 分' }).click());
        const candidates = await page.locator('.result-card').count();
        if (candidates === 0) throw new Error('设置约束后没有候选区域。');
        await act('定位首选区域', () => page.locator('.insight-primary-action').click());
        await page.locator('.selected-summary').waitFor({ state: 'visible' });
        await act('收藏首选区域', () => page.locator('.selected-summary .icon-button').click());
        return {
          candidates,
          selectedRegion: await page.locator('.selected-summary-heading strong').textContent(),
          favoriteCount: await page.locator('.saved-toggle').textContent(),
        };
      },
    );

    await runScenario(
      browser,
      {
        id: 'analyst-desktop',
        persona: '政府研判人员',
        task: '选择三个候选区域，对比指标并导出方案摘要',
        viewport: { width: 1440, height: 900 },
        overlapPairs: [
          ['.modal-header', '.compare-table'],
          ['.map-legend', '.map-attribution'],
        ],
      },
      async ({ page, act }) => {
        const [download] = await Promise.all([
          page.waitForEvent('download'),
          act('导出研判摘要', () => page.getByRole('button', { name: '导出' }).click()),
        ]);
        if (!download.suggestedFilename().endsWith('.csv')) throw new Error('导出文件不是 CSV。');
        for (let index = 0; index < 3; index += 1) {
          await act(`加入第${index + 1}个候选`, () => page.locator('.compare-button').nth(index).click());
        }
        await act('打开区域对比', () => page.getByRole('button', { name: '打开对比' }).click());
        await page.locator('.compare-modal').waitFor({ state: 'visible' });
        const comparedRegions = await page.locator('.compare-row-head .compare-region-head').count();
        if (comparedRegions !== 3) throw new Error(`对比区域数量为 ${comparedRegions}，预期为 3。`);
        await act('关闭区域对比', () => page.getByRole('button', { name: '关闭对比窗口' }).click());
        return { comparedRegions, exportFilename: download.suggestedFilename() };
      },
    );

    await runScenario(
      browser,
      {
        id: 'renter-mobile',
        persona: '手机端通勤用户',
        task: '查看地图摘要，收起并恢复筛选，再调整通勤条件',
        viewport: { width: 390, height: 844 },
        overlapPairs: [
          ['.map-insight-panel', '.maplibregl-ctrl-top-right'],
          ['.prototype-note', '.map-legend'],
          ['.map-legend', '.map-attribution'],
        ],
      },
      async ({ page, act }) => {
        const initialMapHeight = await page.locator('.map-pane').evaluate((element) => Math.round(element.getBoundingClientRect().height));
        if (initialMapHeight < 280) throw new Error(`移动地图高度只有 ${initialMapHeight}px。`);
        await act('收起居住约束', () => page.locator('.mobile-filter-toggle').click());
        if (await page.locator('.filter-content').isVisible()) throw new Error('移动筛选未收起。');
        await act('恢复居住约束', () => page.locator('.mobile-filter-toggle').click());
        if (!(await page.locator('.filter-content').isVisible())) throw new Error('移动筛选未恢复。');
        await act('设置60分钟通勤', () => page.getByRole('button', { name: '60 分' }).click());
        const candidates = await page.locator('.result-card').count();
        if (candidates === 0) throw new Error('移动端调整通勤后没有候选区域。');
        return { initialMapHeight, candidates };
      },
    );
  } finally {
    await browser.close();
  }

  const feedback = buildFeedback(scenarioResults);
  const completed = scenarioResults.filter((result) => result.success).length;
  const criticalIssues = feedback.filter((item) => item.severity === 'critical').length;
  const warnings = feedback.filter((item) => item.severity === 'warning').length;
  const averageScore = Math.round(scenarioResults.reduce((sum, result) => sum + result.score, 0) / scenarioResults.length);
  const report = {
    generatedAt: new Date().toISOString(),
    baseUrl,
    references: ['Ant Design Pro', 'Refine', 'Appsmith', 'react-map-gl', 'Tabler'],
    summary: {
      total: scenarioResults.length,
      completed,
      averageScore,
      criticalIssues,
      warnings,
      verdict: criticalIssues === 0 && completed === scenarioResults.length ? '可进入人工评审' : '需要继续改进',
    },
    feedback,
    scenarios: scenarioResults,
  };
  await writeFile(path.join(outputDirectory, 'latest-report.json'), `${JSON.stringify(report, null, 2)}\n`, 'utf8');
  await writeFile(path.join(outputDirectory, 'latest-report.md'), markdownReport(report), 'utf8');
  console.log(JSON.stringify(report.summary, null, 2));
  if (criticalIssues > 0 || completed !== scenarioResults.length) process.exitCode = 1;
} finally {
  if (previewServer) await previewServer.close();
}
