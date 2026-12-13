import { steps, type Tutorial } from './tutorial';

type Translate = (key: string) => string;
export type TutorialModal = 'list' | 'leave' | 'complete' | 'recap' | 'resume';
const key = (i: number, part: string) => 'tutorial.step.' + steps[i] + '.' + part;
const ref = (t: Translate, i: number) => t('tutorial.helpRef').replace('{topic}', t(key(i, 'topic')));

export function tutorialAnnouncement(t: Translate, state: Tutorial, unavailable: boolean) {
  const i = state.index;
  return state.done
    ? t(key(i, 'done')) + ' ' + t(steps[i+1] ? key(i+1, 'title') : 'tutorial.completeTitle')
    : t(key(i, 'title')) + ' ' + t(unavailable ? 'tutorial.unavailable' : key(i, 'instruction'));
}

export function tutorialMarkup(t: Translate, state: Tutorial, compact: boolean, details: boolean, target: boolean, unavailable: boolean) {
  const i = state.index, label = t('tutorial.practiceLabel'), count = (i+1) + '/' + steps.length;
  if (compact || state.guide !== 'open') {
    return `<button class="tutorial-badge" data-action="tutorial-badge">${state.guide === 'closed' ? label : count}</button>`;
  }
  const heading = `<span class="tutorial-label">${label} ${count}</span>`;
  if (state.done) return `<button class="tutorial-band is-done" data-action="tutorial-advance">${heading}
    <strong>${t('tutorial.doneBadge')}</strong><span class="tutorial-instruction">${t(key(i,'done'))}</span></button>`;
  const hint = details && !unavailable && (steps[i] === 'workers' || steps[i] === 'power');
  return `<section class="tutorial-band${details?' is-detailed':''}">
    <div class="tutorial-head"><button data-action="tutorial-details" aria-expanded="${details}"
      aria-label="${t(details?'tutorial.hideDetails':'tutorial.details')}">${details?'▴':'▾'}</button>
      ${heading}<strong>${t(key(i,'title'))}</strong>
      <span class="tutorial-instruction">${t(unavailable?'tutorial.unavailable':key(i,'instruction'))}</span>
      ${hint?`<span class="tutorial-hint">${t(key(i,'hint'))}</span>`:''}
    </div>
    ${details?`<div class="tutorial-why" tabindex="0">${t(key(i,'why'))}<small>${ref(t,i)}</small></div>
    <div class="tutorial-actions"><button data-action="tutorial-focus" ${target?'':'disabled'}>${t('tutorial.showOnMap')}</button>
    <button data-action="tutorial-skip">${t('tutorial.skip')}</button>
    <button data-action="tutorial-list">${t('tutorial.allSteps')}</button></div>`:''}
  </section>`;
}

export function tutorialMenu(t: Translate, state: Tutorial) {
  const open = state.guide === 'open';
  return `<p role="status">${t('tutorial.notSaved')}</p>
    <button disabled data-action="manual-save">${t('manualSave')}</button>
    <button disabled data-action="save">${t('saveCode')}</button>
    <button disabled data-action="download-json">${t('download')}</button>
    <button disabled data-action="load">${t('load')}</button>
    <p class="muted">${t('tutorial.saveDisabled')}</p>
    <button data-action="tutorial-${open?'close':'resume'}">${t(open?'tutorial.closeGuide':'tutorial.resumeGuide')}</button>
    <button data-action="tutorial-leave">${t('tutorial.leave')}</button>
    <button data-action="help">${t('help')}</button><button data-action="toggle-language">日本語 / English</button>`;
}

export function tutorialModal(t: Translate, state: Tutorial | null, kind: TutorialModal) {
  const button = (action: string, label: string, primary = false) =>
    `<button class="${primary?'primary':'ghost'}-button" data-action="tutorial-${action}">${t('tutorial.'+label)}</button>`;
  const close = `<button class="icon-button modal-close" data-action="dismiss-modal" aria-label="${t('close')}">×</button>`;
  let title: string, body: string;
  switch (kind) {
    case 'recap':
      title='helpRecapButton';
      body=`<p>${t('tutorial.helpRecapIntro')}</p>` + steps.map((_,i) =>
        `<section><h3>${i+1}. ${t(key(i,'title'))}</h3><p>${t(key(i,'why'))}</p><p class="muted">${ref(t,i)}</p></section>`).join('');
      break;
    case 'list':
      if (!state) return '';
      title='listTitle';
      body=steps.map((_,i) => `<div class="tutorial-row"><div>${i+1}. ${t(key(i,'title'))}
        <small>${t('tutorial.status.'+(state.index===i?'current':state.status[i]))}</small></div>
        <button class="secondary-button" data-action="tutorial-jump" data-index="${i}" ${i===state.index?'disabled':''}>${t('tutorial.goToStep')}</button></div>`).join('')
        + `<div class="modal-actions">${button('close','closeGuide')}${button('leave','leave')}</div>`;
      break;
    case 'leave':
      title='leaveTitle';
      body=`<p>${t('tutorial.leaveBody')}</p><div class="modal-actions">${button('title','leaveConfirm',true)}${button('cancel','leaveCancel')}</div>`;
      break;
    case 'complete':
      title='completeTitle';
      body=`<p>${t('tutorial.completeBody')}</p><div class="tutorial-complete">${button('start','startGame',true)}
        ${button('close','keepPracticing')}${button('title','toTitle')}</div>`;
      break;
    case 'resume':
      title='practiceLabel';
      body=`<div class="modal-actions">${button('resume','resumeGuide',true)}${button('leave','leave')}</div>`;
  }
  return `<div class="modal-backdrop" data-modal="tutorial-${kind}"><section class="modal-card floating-card tutorial-card" aria-labelledby="tutorial-heading">
    ${kind==='leave'||kind==='complete'?'':close}<h2 id="tutorial-heading">${t('tutorial.'+title)}</h2>${body}</section></div>`;
}
