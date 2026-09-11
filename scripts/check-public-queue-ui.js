// Run against the loaded local or published game using real guest identity.
// This checks the public queue stage, which has no Session until a pair exists.
async (page) => {
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.waitForFunction(() => document.querySelector('.tutorial-skip') || document.querySelector('.mode-choice'), null, { timeout: 30000 });
  if (await page.locator('.tutorial-skip').count()) await page.getByRole('button', { name: 'Skip Tutorial', exact: true }).click();
  const started = Date.now();
  await page.getByRole('button', { name: 'Online Match', exact: true }).click();
  await page.waitForFunction(() => document.querySelector('.ink-meter.side-1 .ink-meter-name span')?.textContent === 'Bot' || (!document.querySelector('.online-invitation') && !document.querySelector('.mode-choice')), null, { timeout: 25000 });
  const opponent = await page.locator('.ink-meter.side-1 .ink-meter-name span').first().innerText();
  const ms = Date.now() - started;
  if (opponent === 'Bot' && ms < 6900) throw new Error('Fallback skipped the wait');
  await page.screenshot({ path: '.genex/scratch/public-queue-bot.png', scale: 'css' });
  await page.getByRole('button', { name: 'Open game menu', exact: true }).click();
  await page.getByRole('button', { name: opponent === 'Bot' ? 'Back to menu' : 'Leave online', exact: true }).click();
  await page.locator('.mode-choice').waitFor();
  if (errors.length) throw new Error(errors.join('\n'));
  return { opponent, millisecondsFromClick: ms, errors: errors.length };
}
