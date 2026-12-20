import { initializeApp, getApps } from 'firebase/app';
import { getAuth } from 'firebase/auth';
import { getFirestore } from 'firebase/firestore';

const firebaseConfig = {
  apiKey: 'AIzaSyDSx-6eiLqanGXi7V6xnf9HbNssoHTTvHk',
  authDomain: 'pulsetrack-fd648.firebaseapp.com',
  projectId: 'pulsetrack-fd648',
  appId: '1:369154112582:web:b9f59a35b1456a1ab4de47',
};

export const isFirebaseConfigured = Boolean(
  firebaseConfig.apiKey &&
  firebaseConfig.authDomain &&
  firebaseConfig.projectId &&
  firebaseConfig.appId
);

const app = getApps().length ? getApps()[0] : initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);

export { app, auth, db };
