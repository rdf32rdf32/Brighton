// Albion Fan Hub source-level smoke checks (Node.js, no extra dependencies).
// These tests do not replace a manual browser/mobile gameplay test.
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const root = process.cwd();
const file = name => fs.readFileSync(root + '/' + name, 'utf8');
const html = file('index.html');
const app = file('app-r77.js');
const game = file('shootout-r82.js');
const data = file('albion-data-r78.js');
const styles = file('site-current.css');
for (const [name, source] of [['app-r77.js', app], ['shootout-r82.js', game], ['albion-data-r78.js', data]]) {
  new vm.Script(source, { filename: name });
}
const ids = [...html.matchAll(/\bid="([^"]+)"/g)].map(m => m[1]);
assert.equal(new Set(ids).size, ids.length, 'Duplicate HTML IDs');
const brokenLinks = [...html.matchAll(/href="#([^"]+)"/g)].map(m => m[1]).filter(id => !ids.includes(id));
assert.deepEqual(brokenLinks, [], 'Broken internal HTML links');
const assets = [...html.matchAll(/(?:src|href)="([^"]+)"/g)]
  .map(m => m[1].split('?')[0])
  .filter(url => !url.startsWith('#') && !/^(?:https?:|mailto:|data:)/.test(url));
for (const asset of new Set(assets)) assert(fs.existsSync(root + '/' + asset), 'Missing linked asset: ' + asset);
const context = vm.createContext({ window: {} });
vm.runInContext(data, context, { timeout: 3000 });
const quizSource = app.split('/* ===== site-controls.js ===== */')[0];
vm.runInContext(quizSource, context, { timeout: 3000 });
const questions = context.window.ALBION_QUIZ;
assert(questions.length >= 200, 'Quiz bank too small');
for (const q of questions) {
  assert(Array.isArray(q.options) && q.options.length >= 2, 'Quiz options missing');
  assert(Number.isInteger(q.answer) && q.answer >= 0 && q.answer < q.options.length, 'Quiz correct answer invalid');
  assert.equal(new Set(q.options.map(x => String(x).trim().toLowerCase())).size, q.options.length, 'Duplicate quiz options: ' + q.question);
}
const fixtures = context.window.ALBION_DATA_R66.fixtures;
const sunderland = fixtures.find(f=>f.date==='10 Oct 2026' && f.opponent==='Sunderland');
assert(sunderland && sunderland.venue==='A','Sunderland away match missing');
assert.equal(sunderland.albionGoals,2,'Sunderland Albion score');
assert.equal(sunderland.opponentGoals,0,'Sunderland opposition score');
assert.equal(sunderland.result,'0-2','Sunderland home-away score');
assert.equal(context.window.ALBION_DATA_R66.checkedISO,'2026-11-21');
assert.equal(context.window.ALBION_DATA_R66.squadCheckedISO,'2026-11-05');
const kauno = fixtures.find(f=>f.date==='15 Oct 2026' && f.opponent==='FK Kauno Žalgiris');
assert(kauno && kauno.venue==='H','Kauno Zalgiris home fixture missing');
assert.equal(kauno.albionGoals,4,'Kauno Albion score');
assert.equal(kauno.opponentGoals,0,'Kauno opposition score');
assert.equal(kauno.result,'4-0','Kauno result');
assert.equal(kauno.status,'Full-time','Kauno must be treated as completed');
assert(kauno.sourceUrl.includes('brightonandhovealbion.com/'),'Kauno official source missing');
const palace = fixtures.find(f=>f.date==='18 Oct 2026' && f.opponent==='Crystal Palace');
assert(palace && palace.venue==='H' && palace.time==='14:00','Palace home match details incorrect');
assert.equal(palace.albionGoals,5,'Palace derby goals');
assert.equal(palace.opponentGoals,0,'Palace opposition score');
assert.equal(palace.result,'5-0','Palace derby result');
assert.equal(palace.status,'Full-time','Palace derby not recorded as complete');
assert(palace.sourceUrl.includes('brightonandhovealbion.com/'),'Palace match report link missing');
const jablonec = fixtures.find(f => f.date==='22 Oct 2026' && f.opponent==='FK Jablonec');
assert(jablonec && jablonec.venue==='A' && jablonec.time==='17:45','Jablonec away fixture missing');
assert.equal(jablonec.albionGoals,0,'Jablonec Albion goals');
assert.equal(jablonec.opponentGoals,0,'Jablonec opposition goals');
assert.equal(jablonec.status,'Full-time','Jablonec must be completed');
assert.equal(jablonec.resultOutcome,'D','Jablonec drawn result');
assert(jablonec.reportUrl.includes('brightonandhovealbion.com/'),'Missing official match report');
const liverpool=fixtures.find(f=>f.date==='25 Oct 2026' && f.opponent==='Liverpool');
assert(liverpool && liverpool.venue==='A' && liverpool.albionGoals===0 && liverpool.opponentGoals===2,'Liverpool final score missing');
const completedNow = fixtures.filter(f=>Number.isFinite(f.albionGoals)&&Number.isFinite(f.opponentGoals));
assert.equal(completedNow.length,18,'Expected 18 matches through Hull');
assert.equal(completedNow.reduce((sum,f)=>sum+f.albionGoals,0),40,'All-competition goals scored');
assert.equal(completedNow.reduce((sum,f)=>sum+f.opponentGoals,0),13,'All-competition goals conceded');
assert(html.includes('albion-data-r78.js?v=20261124-' + context.window.ALBION_DATA_R66.version),'Result data cache not updated');
assert(html.includes('professional-r111-20261230'),'Release metadata not updated');
assert(app.includes('Number.isFinite(fixture.albionGoals) && Number.isFinite(fixture.opponentGoals)'),'Canonical scores must drive fixture cards');
assert(fixtures.length >= 20, 'Fixture list too short');
for (const f of fixtures) {
  assert(/^\d{1,2} [A-Z][a-z]{2} 20\d{2}$/.test(f.date), 'Invalid fixture date: ' + f.date);
  assert(f.venue === 'H' || f.venue === 'A', 'Invalid venue: ' + f.opponent);
  assert(Number.isFinite(f.albionGoals) === Number.isFinite(f.opponentGoals), 'Partial result: ' + f.opponent);
}
const elements = new Map();
const get = id => {
  if (id === 'playerProfileGrid') return null;
  if (!elements.has(id)) elements.set(id, {
    textContent: '', innerHTML: '', handlers: {},
    addEventListener(type, fn) { this.handlers[type] = fn; },
    querySelectorAll() { return []; },
  });
  return elements.get(id);
};
const document = { getElementById: get, querySelectorAll() { return []; } };
const begin = app.indexOf('/* ===== consolidated from r70-enhancements.js ===== */');
const end = app.indexOf('/* ===== consolidated from r75-enhancements.js ===== */', begin);
assert(begin >= 0 && end > begin, 'Result module boundaries missing');
new Function('window','document','MutationObserver',app.slice(begin,end))(context.window, document, function() {});
const resultHTML = get('resultsList').innerHTML;
assert(get('heroLatestResult').innerHTML.includes('Hull City 2–0 Albion'),'Latest verified score must appear in hero');
assert(get('matchCentreLatestResult').innerHTML.includes('Hull City 2–0 Albion'),'Latest verified score must appear in match centre');
const monthlyGroups = (resultHTML.match(/<details class="result-month"/g) || []).length;
const openGroups = (resultHTML.match(/<details class="result-month" open/g) || []).length;
const cards = (resultHTML.match(/class="result-card /g) || []).length;
const completed = fixtures.filter(f => Number.isFinite(f.albionGoals) && Number.isFinite(f.opponentGoals));
const monthCount = new Set(completed.map(f => f.date.split(' ').slice(1).join(' '))).size;
assert.equal(monthlyGroups, monthCount, 'Monthly result groups missing');
assert.equal(openGroups, monthlyGroups ? 1 : 0, 'Latest month not exclusively open');
assert.equal(cards, completed.length, 'Not all completed results render');
assert.equal(typeof get('expandResultsMonths').handlers.click, 'function', 'Expand months not wired');
assert.equal(typeof get('collapseResultsMonths').handlers.click, 'function', 'Collapse months not wired');
assert(styles.includes('.result-month-games'), 'Missing monthly results styles');
assert(html.includes('site-current.css?v=20261121-r102-mobile'),'Current stylesheet missing');
assert(!app.includes('Fixture score integrity", (C.fixtures || [])'),'Diagnostics must not reference unscoped C');
assert(html.includes('site-reliability.js?v=20261015-r92'),'Football data warnings missing');
assert(!html.includes('site-r83.css?v='),'Historical overrides are still linked');
// Exercise the actual keeper geometry helpers with SVG offsets absent (mobile WebKit).
const geometryStart = game.indexOf('  function keeperDimensions()');
const geometryEnd = game.indexOf('  function resetCrowd()', geometryStart);
assert(geometryStart >= 0 && geometryEnd > geometryStart, 'Keeper positioning helpers missing');
const geometrySource = game.slice(geometryStart, geometryEnd);
function checkKeeperLine({ stageHeight, stageWidth, keeperWidth, mobile, cssWidth }) {
  const style = { setProperty(key, value) { this[key] = value; } };
  const stageStyle = {};
  const keeperNode = {
    style,
    clientWidth: 0,
    // Intentionally no offsetWidth or offsetHeight: matches SVG behaviour
    // on devices where these HTML-only offsets are unavailable.
    getBoundingClientRect: () => ({ width: keeperWidth, height: keeperWidth * 250 / 180 }),
  };
  const stageNode = {
    clientWidth: stageWidth, clientHeight: stageHeight,
    style: { setProperty(key, value) { stageStyle[key] = value; } },
  };
  const helpers = new Function('keeper','stage','window','syncGoalBox',
    'PITCH_GOAL_LINE_RATIO','keeperBootRatio','mobilePenaltyLayout','goalBox','clamp',
    geometrySource + '\nreturn {keeperDimensions,positionKeeperOnLine};')(
      keeperNode,stageNode,{getComputedStyle:()=>({width:cssWidth || keeperWidth + 'px'})},
      ()=>{},315/650,229/250,()=>mobile,{height:.365,width:.48},(v,a,b)=>Math.max(a,Math.min(b,v)));
  const dimensions = helpers.keeperDimensions();
  assert(Math.abs(dimensions.width - keeperWidth) < 0.01, 'SVG keeper width was underestimated');
  helpers.positionKeeperOnLine();
  const paintedLine = stageHeight * 315 / 650;
  const bootY = parseFloat(style.top) + dimensions.height * 229 / 250;
  const inset = paintedLine - bootY;
  const expectedInset=mobile?Math.min(2,Math.max(1,stageHeight*.0035)):.7;
  assert(Math.abs(inset-expectedInset)<.01,
    'Keeper boots are not on/behind painted goal line');
  assert.equal(style.left, '50%');
  assert.equal(style.transform, 'translateX(-50%)');
  const topOnLine = style.top;
  style.left = '54%';
  helpers.positionKeeperOnLine(true);
  assert.equal(style.left, '54%', 'Keeper lateral shuffle was reset');
  assert.equal(style.top, topOnLine, 'Keeper shuffle changed his goal-line depth');
  assert.equal(style['--keeper-lateral-position'], '54%', 'CSS keeper lateral variable not updated');
  return inset;
}
checkKeeperLine({stageHeight:480,stageWidth:390,keeperWidth:64,mobile:true});
checkKeeperLine({stageHeight:320,stageWidth:736,keeperWidth:70,mobile:true});
checkKeeperLine({stageHeight:560,stageWidth:1050,keeperWidth:94,mobile:false});
// Keeper control regressions: mouse hover shuffles; dives require a whistle.
assert(game.includes('function shuffleKeeperOnLine(point)'), 'Pre-whistle shuffle controller missing');
assert(game.includes('positionKeeperOnLine(state.phase === "palace-prewhistle")'),'Rotation must retain goalkeeper line position');
assert(game.includes('keyboard-direction'),'Directional arrow saves missing');
assert(styles.includes('left:var(--keeper-lateral-position,50%)!important'), 'Legacy CSS still pins keeper to centre');
assert(game.includes('state.phase !== "palace-run" || state.pendingDive'), 'Dive must be gated until whistle');
assert(game.includes('shuffleKeeperOnLine(eventStagePoint(event));'), 'Mouse hover does not steer keeper');
assert(game.includes('queueEarlyDive(target, "mouse-direction")'), 'Mouse direction must dive during run-up');
assert(game.includes('takeUserDive(target, "mouse-direction")'), 'Mouse direction must dive on contact');
assert(!game.includes('data-early-dive="left"'), 'Illegal pre-whistle dive button still present');
assert(game.includes('gameRun: state.gameRun + 1'), 'Restart state guard regression');
assert(game.includes('await sleep(1900)'), 'Pre-whistle decision window regression');
assert(game.includes('xf: .70, yf: .78'), 'Mobile shot movement regression');
console.log('PASS: JS syntax, local assets, anchors, ' + questions.length + ' quiz questions, ' + fixtures.length + ' fixtures, ' + monthlyGroups + ' result months / ' + cards + ' results, penalty guards');
