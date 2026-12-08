import { initializeTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { readFileSync } from 'fs';
import { doc, setDoc, getDoc, getDocs, collection, updateDoc, deleteDoc, serverTimestamp, Timestamp, increment } from 'firebase/firestore';
import { ref, uploadBytes, getBytes, deleteObject } from 'firebase/storage';
// Lancer depuis tests/ : npm install puis npm test (Java requis pour les émulateurs)
const R = process.argv[2] || '..';
const env = await initializeTestEnvironment({
  projectId: 'demo-si',
  firestore: { rules: readFileSync(R + '/firestore.rules', 'utf8'), host: '127.0.0.1', port: 8080 },
  storage: { rules: readFileSync(R + '/storage.rules', 'utf8'), host: '127.0.0.1', port: 9199 },
});
await env.withSecurityRulesDisabled(async c => {
  await setDoc(doc(c.firestore(), 'staff/comptoir1'), { role: 'comptoir' });
  await setDoc(doc(c.firestore(), 'staff/op1'), { role: 'operateur' });
  await setDoc(doc(c.firestore(), 'config/auth'), { pin: '1234' });
  await setDoc(doc(c.firestore(), 'commerces/1'), { nom: 'x' });
});
const anon = env.authenticatedContext('anonA', { firebase: { sign_in_provider: 'anonymous' } });
const anonB = env.authenticatedContext('anonB', { firebase: { sign_in_provider: 'anonymous' } });
const unauth = env.unauthenticatedContext();
const staff = env.authenticatedContext('comptoir1');
const op = env.authenticatedContext('op1');
const job = (uid, extra = {}) => ({ ownerUid: uid, prenom: 'Marie', type: 'nb', fichiers: [{ fileName: 'a.pdf', storagePath: `uploads/${uid}/j1/0-a.pdf`, pages: 2 }], totalPages: 2, prix: 0.8, statut: 'en_attente', createdAt: serverTimestamp(), expireAt: Timestamp.fromMillis(Date.now() + 24 * 3600e3), ...extra });
let n = 0, fail = 0;
async function t(name, p) { n++; try { await p; console.log('ok  ', name); } catch (e) { fail++; console.log('FAIL', name, e.message); } }
const af = anon.firestore();
await t('anon crée une demande valide', assertSucceeds(setDoc(doc(af, 'impressions/j1'), job('anonA'))));
await t('non connecté ne peut pas créer', assertFails(setDoc(doc(unauth.firestore(), 'impressions/j2'), job('x'))));
await t('anon ne peut pas usurper ownerUid', assertFails(setDoc(doc(af, 'impressions/j3'), job('anonB'))));
await t('anon ne peut pas créer statut imprime', assertFails(setDoc(doc(af, 'impressions/j4'), job('anonA', { statut: 'imprime' }))));
await t('anon ne peut pas ajouter un champ', assertFails(setDoc(doc(af, 'impressions/j5'), job('anonA', { pirate: 1 }))));
await t('anon expireAt > 25h refusé', assertFails(setDoc(doc(af, 'impressions/j6'), job('anonA', { expireAt: Timestamp.fromMillis(Date.now() + 90 * 24 * 3600e3) }))));
await t('anon ne lit pas sa demande', assertFails(getDoc(doc(af, 'impressions/j1'))));
await t('anon ne liste pas les demandes', assertFails(getDocs(collection(af, 'impressions'))));
await t('anon ne modifie pas', assertFails(updateDoc(doc(af, 'impressions/j1'), { statut: 'imprime' })));
await t('anon ne lit pas config/auth (PIN)', assertFails(getDoc(doc(af, 'config/auth'))));
await t('anon ne lit pas commerces', assertFails(getDocs(collection(af, 'commerces'))));
await t('anon ne se donne pas le rôle staff', assertFails(setDoc(doc(af, 'staff/anonA'), { role: 'operateur' })));
await t('comptoir lit les demandes', assertSucceeds(getDocs(collection(staff.firestore(), 'impressions'))));
await t('comptoir modifie le statut', assertSucceeds(updateDoc(doc(staff.firestore(), 'impressions/j1'), { statut: 'imprime', treatedAt: serverTimestamp() })));
await t('comptoir lit son rôle', assertSucceeds(getDoc(doc(staff.firestore(), 'staff/comptoir1'))));
await t('comptoir ne lit pas commerces', assertFails(getDocs(collection(staff.firestore(), 'commerces'))));
await t('opérateur lit les demandes', assertSucceeds(getDocs(collection(op.firestore(), 'impressions'))));
await t('opérateur lit/écrit commerces', assertSucceeds(setDoc(doc(op.firestore(), 'commerces/2'), { nom: 'y' })));
await t('comptoir supprime', assertSucceeds(deleteDoc(doc(staff.firestore(), 'impressions/j1'))));
// Statistiques par jour
const inc = (o) => setDoc(doc(o.firestore(), 'stats/2026-12-08'), { ca: increment(0.8), count: increment(1), pages: increment(2) }, { merge: true });
await t('comptoir incrémente les stats', assertSucceeds(inc(staff)));
await t('comptoir incrémente encore (mise à jour)', assertSucceeds(inc(staff)));
await t('opérateur lit les stats', assertSucceeds(getDocs(collection(op.firestore(), 'stats'))));
await t('anon ne lit pas les stats', assertFails(getDocs(collection(af, 'stats'))));
await t('anon ne gonfle pas les stats', assertFails(inc(anon)));
await t('comptoir ne met pas de donnée perso dans stats', assertFails(setDoc(doc(staff.firestore(), 'stats/2026-12-09'), { ca: 1, count: 1, pages: 1, prenom: 'Marie' })));
await t('comptoir ne supprime pas les stats', assertFails(deleteDoc(doc(staff.firestore(), 'stats/2026-12-08'))));
// Storage
const pdf = new Uint8Array([37, 80, 68, 70]);
const as = anon.storage();
await t('anon dépose un PDF dans son dossier', assertSucceeds(uploadBytes(ref(as, 'uploads/anonA/j1/0-a.pdf'), pdf, { contentType: 'application/pdf' })));
await t('anon ne dépose pas chez un autre', assertFails(uploadBytes(ref(as, 'uploads/anonB/j1/0-a.pdf'), pdf, { contentType: 'application/pdf' })));
await t('anon ne dépose pas un .exe', assertFails(uploadBytes(ref(as, 'uploads/anonA/j1/1-x.exe'), pdf, { contentType: 'application/x-msdownload' })));
await t('anon ne remplace pas un fichier', assertFails(uploadBytes(ref(as, 'uploads/anonA/j1/0-a.pdf'), pdf, { contentType: 'application/pdf' })));
await t('anon ne relit pas le fichier', assertFails(getBytes(ref(as, 'uploads/anonA/j1/0-a.pdf'))));
await t('autre anon ne lit pas', assertFails(getBytes(ref(anonB.storage(), 'uploads/anonA/j1/0-a.pdf'))));
await t('non connecté ne dépose pas', assertFails(uploadBytes(ref(unauth.storage(), 'uploads/x/j1/0-a.pdf'), pdf, { contentType: 'application/pdf' })));
await t('comptoir lit le fichier', assertSucceeds(getBytes(ref(staff.storage(), 'uploads/anonA/j1/0-a.pdf'))));
await t('comptoir supprime le fichier', assertSucceeds(deleteObject(ref(staff.storage(), 'uploads/anonA/j1/0-a.pdf'))));
await env.cleanup();
console.log(`${n - fail}/${n} tests OK`);
process.exit(fail ? 1 : 0);
