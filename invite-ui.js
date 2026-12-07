// 추천인 코드 한 줄 UI — 내 페이지(코드 공유가 켜진 회원)와 관리자 화면이 같이 써요.
import { h, toast, copyText, formatDate, appUrl } from './util.js';
import { deleteInvite, inviteLeft } from './store.js';

/** 코드 · 메모 · 사용 횟수 막대 · 복사/링크/(횟수 변경)/삭제 */
export function inviteRow(i, reload, { showOwner = false, onEdit = null } = {}) {
  const left = inviteLeft(i);
  const used = i.uses || 0;
  const unlimited = i.maxUses == null;
  const pct = unlimited ? 0 : Math.min(100, Math.round((used / i.maxUses) * 100));
  return h('li', { class: 'invite-row' + (left === 0 ? ' spent' : '') },
    h('div', { class: 'inv-top' },
      h('code', { class: 'inv-code' }, i.id),
      i.memo ? h('span', { class: 'inv-memo' }, i.memo) : null,
      showOwner ? h('span', { class: 'chip' }, i.ownerName || '') : null,
      h('span', { class: 'grow' }),
      h('time', {}, formatDate(i.createdAt, false))),
    h('div', { class: 'inv-bar' },
      h('div', { class: 'meter', role: 'img', 'aria-label': unlimited ? '횟수 제한 없음' : `${used}/${i.maxUses} 사용` }, h('i', { style: { width: `${pct}%` } })),
      h('span', { class: 'inv-count' }, unlimited ? `${used}회 사용 · 횟수 제한 없음(이전 코드)` : left === 0 ? `${used}/${i.maxUses} · 모두 사용` : `${used}/${i.maxUses} 사용 · ${left}회 남음`)),
    h('div', { class: 'inv-act' },
      h('button', { class: 'link-btn', type: 'button', async onClick() { toast((await copyText(i.id)) ? '코드를 복사했어요' : '복사 실패'); } }, '코드 복사'),
      h('button', { class: 'link-btn', type: 'button', async onClick() { toast((await copyText(appUrl(`/login?code=${i.id}`))) ? '초대 링크를 복사했어요' : '복사 실패'); } }, '초대 링크'),
      onEdit ? h('button', { class: 'link-btn', type: 'button', onClick() { onEdit(i); } }, '횟수 변경') : null,
      h('button', { class: 'link-btn danger', type: 'button', async onClick() {
        if (confirm(`코드 ${i.id} 를 삭제할까요? 이 코드로는 더 이상 가입할 수 없어요.`)) await deleteInvite(i.id).then(reload).catch(() => toast('삭제 실패'));
      } }, '삭제')));
}
