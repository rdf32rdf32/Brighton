const {test, expect} = require('@playwright/test');

test.use({hasTouch:true, reducedMotion:'reduce'});
test.setTimeout(50000);
async function open(page) {
  await page.addInitScript(() => {
    localStorage.setItem('albionCookieNotice', 'accepted');
    localStorage.setItem('albionShootoutTutorial', 'done');
  });
  await page.goto('/', {waitUntil:'domcontentloaded'});
  await page.locator('.hero-game-tabs a[href="#shootout"]').click();
  await expect(page).toHaveURL(/#shootout$/);
  const stage = page.locator('#penaltyStage');
  await stage.scrollIntoViewIfNeeded();
  await expect(stage).toHaveClass(/is-aiming/);
  return stage;
}

async function touch(stage, type, pt, pointerId = 19) {
  await stage.dispatchEvent(type, {clientX:pt.x, clientY:pt.y, pointerId,
    pointerType:'touch', isPrimary:true, button:0, buttons:type==='pointerup'?0:1, cancelable:true});
}

async function ready(page, stage) {
  await stage.focus();
  await page.keyboard.press('Enter');
  const button = page.locator('#palaceReadyButton');
  await expect(button).toBeFocused();
  return button;
}

test('penalty input: turf rejects sideways swipes and retains low shots', async ({page}) => {
  await page.setViewportSize({width:390,height:844});
  const stage = await open(page);
  const goal = await page.locator('#goalMouth').boundingBox();
  const pitch = await stage.boundingBox();
  const floor = goal.y + goal.height;
  const centre = goal.x + goal.width / 2;
  const y = Math.max(floor + pitch.height * .026, pitch.y + pitch.height * .516);
  const turf = {x:pitch.x + pitch.width * .024, y};
  await touch(stage, 'pointerdown', turf);
  await touch(stage, 'pointermove', {x:centre,y});
  await touch(stage, 'pointerup', {x:centre,y});
  await expect(stage).toHaveClass(/is-aiming/);
  const start = {x:centre,y:pitch.y+pitch.height*.8};
  const end = {x:centre+15,y:start.y-Math.max(13,pitch.height*.028)};
  await touch(stage, 'pointerdown', start);
  await touch(stage, 'pointermove', end);
  await expect(page.locator('#aimReticle')).toHaveClass(/aim-low/);
  await touch(stage, 'pointerup', end);
  await expect(stage).toHaveClass(/is-locked/);
  const reset = await open(page);
  const low = await page.locator('#goalMouth').boundingBox();
  const lowY = low.y + low.height + 5;
  await touch(reset,'pointerdown',{x:low.x+low.width*.4,y:lowY});
  await touch(reset,'pointermove',{x:low.x+low.width*.5,y:lowY});
  await expect(page.locator('#aimReticle')).toHaveClass(/aim-low/);
  await touch(reset,'pointerup',{x:low.x+low.width*.5,y:lowY});
  await expect(reset).toHaveClass(/is-locked/);
  await open(page);
  await page.locator('[data-low-shot="left"]').click();
  await expect(page.locator('#penaltyStage')).toHaveClass(/is-locked/);
});

test('penalty input: held shuffle is ignored but a fresh swipe commits', async ({page}) => {
  await page.setViewportSize({width:390,height:844});
  const stage = await open(page);
  await (await ready(page,stage)).click();
  await expect(stage).toHaveClass(/pre-whistle-save-window/, {timeout:18000});
  const box = await stage.boundingBox();
  const left = {x:box.x+box.width*.3,y:box.y+box.height*.32};
  const right = {x:box.x+box.width*.7,y:left.y};
  await touch(stage,'pointerdown',left);
  const initial = await page.locator('#keeperFigure').evaluate(e=>e.style.left);
  await touch(stage,'pointermove',right);
  await expect.poll(()=>page.locator('#keeperFigure').evaluate(e=>e.style.left)).not.toBe(initial);
  await expect(stage).not.toHaveClass(/pre-whistle-save-window/, {timeout:18000});
  await touch(stage,'pointermove',left);
  await touch(stage,'pointerup',left);
  expect(await stage.getAttribute('data-early-commit')).toBeNull();
  await touch(stage,'pointerdown',left,20);
  await touch(stage,'pointermove',right,20);
  await expect(stage).toHaveAttribute('data-early-commit','true');
  await touch(stage,'pointerup',right,20);
});

for (const key of ['Enter','Space']) test('penalty input: Ready returns keyboard focus ('+key+')', async ({page}) => {
  const stage = await open(page);
  await ready(page,stage);
  const y = await page.evaluate(()=>window.scrollY);
  await page.keyboard.press(key);
  await expect(stage).toBeFocused();
  expect(await page.evaluate(()=>window.scrollY)).toBeCloseTo(y,0);
  await expect(stage).toHaveClass(/pre-whistle-save-window/, {timeout:18000});
  const initial = await page.locator('#keeperFigure').evaluate(e=>e.style.left);
  await page.keyboard.press('ArrowRight');
  await expect.poll(()=>page.locator('#keeperFigure').evaluate(e=>e.style.left)).not.toBe(initial);
  await expect(stage).not.toHaveClass(/pre-whistle-save-window/, {timeout:18000});
  await page.keyboard.press('3');
  await expect(stage).toHaveAttribute('data-early-commit','true');
  await expect(stage).toHaveAttribute('data-save-choice',/right/);
});
