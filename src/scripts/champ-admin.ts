// Champ « Mot de passe admin » des pages d'administration.
// Quand l'admin s'est connecté avec son compte, l'appli garde sur l'appareil une clé admin
// (« cle.… », longue) à la place du mot de passe. On ne l'affiche pas en points (trompeur) :
// le champ est remplacé par « Connecté en admin », avec un bouton pour saisir un mot de passe.
export function champAdmin(input: HTMLInputElement) {
  if (!input.value.startsWith('cle.')) return;
  const label = document.querySelector<HTMLElement>(`label[for="${input.id}"]`);
  let nom = '';
  try { nom = localStorage.getItem('acbt-pilot') || ''; } catch { /* privé */ }
  const bloc = document.createElement('div');
  bloc.className = 'admin-connecte';
  bloc.style.cssText = 'display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;margin:14px 0 6px;padding:10px 13px;border:1px solid var(--line);border-radius:10px;background:var(--surface-2, var(--surface));color:var(--ink);font-size:.92rem';
  const txt = document.createElement('span');
  txt.innerHTML = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="vertical-align:-3px;margin-right:6px;color:var(--navy, #0b2d52)"><path d="M20 6 9 17l-5-5"/></svg>';
  const b = document.createElement('b');
  b.textContent = nom ? `Connecté en admin (${nom})` : 'Connecté en admin avec votre compte';
  txt.append(b);
  const autre = document.createElement('button');
  autre.type = 'button';
  autre.textContent = 'Saisir le mot de passe';
  autre.style.cssText = 'background:none;border:0;padding:4px 0;font:inherit;font-size:.85rem;color:var(--accent, #1d5fa8);text-decoration:underline;cursor:pointer';
  autre.addEventListener('click', () => {
    input.value = '';
    bloc.remove();
    if (label) label.hidden = false;
    input.hidden = false;
    input.focus();
  });
  bloc.append(txt, autre);
  if (label) label.hidden = true;
  input.hidden = true;
  input.after(bloc);
}
