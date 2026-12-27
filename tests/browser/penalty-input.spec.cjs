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
  // Playwright round trips can exhaust the short reduced-motion run-up.
  // Observe the whistle transition in the page and exercise both gestures there.
  const result = await stage.evaluate(el => new Promise((resolve, reject) => {
    if (!el.classList.contains('pre-whistle-save-window')) {
      reject(new Error('The shuffle window ended before the gesture began'));
      return;
    }
    const box = el.getBoundingClientRect();
    const left = {x:box.x+box.width*.3,y:box.y+box.height*.32};
    const right = {x:box.x+box.width*.7,y:left.y};
    const send = (type, pt, pointerId) => el.dispatchEvent(new PointerEvent(type, {
      bubbles:true, cancelable:true, clientX:pt.x, clientY:pt.y, pointerId,
      pointerType:'touch', isPrimary:true, button:0, buttons:type==='pointerup'?0:1
    }));
    const keeper = document.getElementById('keeperFigure');
    send('pointerdown',left,19);
    const initial = keeper.style.left;
    send('pointermove',right,19);
    const shuffled = keeper.style.left !== initial;

    const watchdog = setTimeout(() => {
      observer.disconnect();
      reject(new Error('The whistle transition did not occur'));
    }, 5000);
    const observer = new MutationObserver(() => {
      if (el.classList.contains('pre-whistle-save-window')) return;
      observer.disconnect();
      clearTimeout(watchdog);
      send('pointermove',left,19);
      send('pointerup',left,19);
      const held = el.getAttribute('data-early-commit');
      send('pointerdown',left,20);
      send('pointermove',right,20);
      send('pointerup',right,20);
      resolve({shuffled, held, fresh:el.getAttribute('data-early-commit')});
    });
    observer.observe(el, {attributes:true, attributeFilter:['class']});
  }));
  expect(result).toEqual({shuffled:true, held:null, fresh:'true'});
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

test('penalty input: secondary mouse buttons cannot shoot', async ({page}) => {
  const stage = await open(page);
  const result = await stage.evaluate(el => {
    const goal = document.getElementById('goalMouth').getBoundingClientRect();
    const send=(type,x,button,buttons)=>el.dispatchEvent(new PointerEvent(type,{bubbles:true,cancelable:true,pointerType:'mouse',pointerId:1,isPrimary:true,clientX:x,clientY:goal.y+goal.height*.75,button,buttons}));
    const x=goal.x+goal.width*.3, end=goal.x+goal.width*.65;
    for (const [button,buttons] of [[2,2],[1,4]]) {
      send('pointerdown',x,button,buttons);send('pointermove',end,-1,buttons);send('pointerup',end,button,0);
      if (!el.classList.contains('is-aiming')) return false;
    }
    send('pointerdown',x,0,1);send('pointermove',end,-1,1);send('pointerup',end,0,0);
    return el.classList.contains('is-locked');
  });
  expect(result).toBe(true);
});

test('penalty input: a held arrow cannot dive across whistle', async ({page}) => {
  const stage=await open(page);
  await (await ready(page,stage)).click();
  await expect(stage).toHaveClass(/pre-whistle-save-window/, {timeout:18000});
  const result=await stage.evaluate(el=>new Promise((resolve,reject)=>{
    const send=repeat=>el.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowRight',repeat,bubbles:true,cancelable:true}));
    send(false);send(true);
    const timer=setTimeout(()=>{observer.disconnect();reject(new Error('No whistle'));},5000);
    const observer=new MutationObserver(()=>{
      if(el.classList.contains('pre-whistle-save-window')) return;
      observer.disconnect();clearTimeout(timer);
      send(true);const held=el.getAttribute('data-early-commit');
      send(false);resolve({held,fresh:el.getAttribute('data-early-commit')});
    });observer.observe(el,{attributes:true,attributeFilter:['class']});
  }));
  expect(result).toEqual({held:null,fresh:'true'});
});

test('penalty input: untracked mouse release does not dive during reaction', async ({page})=>{
  const stage=await open(page);
  await (await ready(page,stage)).click();
  await expect(stage).toHaveClass(/pre-whistle-save-window/, {timeout:18000});
  const result=await stage.evaluate(el=>new Promise((resolve,reject)=>{
    const goal=document.getElementById('goalMouth').getBoundingClientRect();
    const send=(type,buttons)=>el.dispatchEvent(new PointerEvent(type,{bubbles:true,cancelable:true,pointerType:'mouse',pointerId:1,isPrimary:true,clientX:goal.x+goal.width*.15,clientY:goal.y+goal.height*.5,button:0,buttons}));
    const timer=setTimeout(()=>{observer.disconnect();reject(new Error('No reaction window'));},5000);
    const observer=new MutationObserver(()=>{
      if(!el.classList.contains('is-save-window'))return;
      observer.disconnect();clearTimeout(timer);
      send('pointerup',0);const orphan=el.getAttribute('data-save-choice');
      send('pointerdown',1);send('pointerup',0);resolve({orphan,fresh:el.getAttribute('data-save-choice')});
    });observer.observe(el,{attributes:true,attributeFilter:['class']});
  }));
  expect(result.orphan).toBeNull();
  expect(result.fresh).toMatch(/left/);
});

test('penalty input: unrelated cancellation leaves active drag intact; lost capture cancels it', async ({page})=>{
  const stage=await open(page);
  const goal=await page.locator('#goalMouth').boundingBox();
  const start={x:goal.x+goal.width*.3,y:goal.y+goal.height*.75};
  const end={x:goal.x+goal.width*.65,y:start.y};
  await touch(stage,'pointerdown',start,20);
  await touch(stage,'pointercancel',start,21);
  await expect(stage).toHaveClass(/is-drag-aiming/);
  await touch(stage,'lostpointercapture',start,20);
  await expect(stage).not.toHaveClass(/is-drag-aiming/);
  await touch(stage,'pointerup',end,20);
  await expect(stage).toHaveClass(/is-aiming/);
  await touch(stage,'pointerdown',start,22);
  await touch(stage,'pointermove',end,22);
  await touch(stage,'pointerup',end,22);
  await expect(stage).toHaveClass(/is-locked/);
});

test('penalty input: cancelled legacy touch cannot fire a delayed shot',async({page})=>{
  await page.addInitScript(()=>{Object.defineProperty(window,'PointerEvent',{value:undefined,configurable:true});});
  const stage=await open(page);
  const result=await stage.evaluate(el=>{
    const goal=document.getElementById('goalMouth').getBoundingClientRect();
    const start={clientX:goal.x+goal.width*.3,clientY:goal.y+goal.height*.7};
    const end={clientX:goal.x+goal.width*.65,clientY:start.clientY};
    const send=(type,point)=>{
      const event=new Event(type,{bubbles:true,cancelable:true});
      Object.defineProperties(event,{touches:{value:type==='touchend'||type==='touchcancel'?[]:[point]},changedTouches:{value:[point]}});
      el.dispatchEvent(event);
    };
    send('touchstart',start);send('touchcancel',start);send('touchend',end);
    const cancelled=el.classList.contains('is-aiming');
    send('touchstart',start);send('touchmove',end);send('touchend',end);
    return {cancelled,fresh:el.classList.contains('is-locked')};
  });
  expect(result).toEqual({cancelled:true,fresh:true});
});
