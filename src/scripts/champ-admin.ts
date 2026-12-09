// Champ « Mot de passe admin » des pages d'administration : il ne s'affiche jamais (Hugo, 09/12/2026).
// Un administrateur a sur son appareil sa clé admin (« cle.… », remise à la connexion avec son compte),
// ou l'ancien mot de passe admin : le champ, caché, la contient et part avec chaque action.
// Sans droits admin :
//   - page en consultation (ex. Alertes météo) : html.sans-admin, les boutons d'action sont masqués par la page ;
//   - autre page admin : retour à l'onglet Compte.
import { url } from '../lib/utils';

export const estAdminIci = () => { try { return !!localStorage.getItem('acbt-admin-alertes'); } catch { return false; } };

export function champAdmin(input: HTMLInputElement, o: { consultation?: boolean } = {}) {
  if (!input.value) { try { input.value = localStorage.getItem('acbt-admin-alertes') || ''; } catch { /* privé */ } }
  const label = document.querySelector<HTMLElement>(`label[for="${input.id}"]`);
  input.hidden = true;
  if (label) label.hidden = true;
  // Carte qui ne servait qu'au mot de passe (et à son bouton) : cachée aussi
  const carte = input.closest<HTMLElement>('.zone-mdp, #z-mdp');
  const admin = !!input.value;
  if (carte && (!admin || !carte.querySelector('.erreur, .ok, .note'))) carte.hidden = true;
  if (admin) return true;
  document.documentElement.classList.add('sans-admin');
  if (!o.consultation) location.replace(url('/membre/#compte'));
  return false;
}
