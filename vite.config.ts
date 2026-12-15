import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import path from 'node:path'

// Bibliothèques mises à part (audit du 15/12/2026) : leur contenu ne change
// qu'avec leur version, leurs fichiers restent donc en cache d'une mise en
// prod à l'autre. Chargées dès l'ouverture du BO, jamais plus tard, comme le
// petit module d'exécution de rolldown qu'elles importent.
const STABLE_CHUNKS = new Set(['vendor-firebase', 'vendor-react', 'rolldown-runtime'])

// https://vite.dev/config/
export default defineConfig(({ command }) => {
  // Repère de la publication (AAAAMMJJHHMMSS, UTC), « dev » en local.
  const buildId = command === 'serve' ? 'dev' : new Date().toISOString().slice(0, 19).replace(/[-:T]/g, '')
  return {
    plugins: [react(), tailwindcss()],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, './src'),
      },
    },
    // Le build livré est servi à la racine de portail.konodal.com (site
    // Firebase Hosting konodal-portail, cf. firebase.json) : base par défaut
    // « / ». Le code passe quand même par import.meta.env.BASE_URL (main.tsx,
    // appBaseUrl), au cas où le BO repasserait sous un préfixe.
    // Vrai uniquement quand Vite *sert* l'app en local (`npm run dev` comme
    // `npm run dev:prod`), faux dans tout `vite build`. import.meta.env.DEV ne
    // convient pas : il vaut aussi true dans un build `--mode development`
    // (`npm run build:dev`), donc le repère d'environnement se retrouverait
    // dans un artefact déployable, face à de vrais utilisateurs. Inliné à la
    // compilation, donc le composant qui le teste est éliminé du bundle.
    // __BUILD_ID__ : lu par main.tsx (<html data-build>).
    define: {
      __DEV_SERVER__: JSON.stringify(command === 'serve'),
      __BUILD_ID__: JSON.stringify(buildId),
    },
    build: {
      rolldownOptions: {
        output: {
          codeSplitting: {
            groups: [
              { name: 'vendor-firebase', test: /node_modules[\\/](@firebase|firebase)[\\/]/ },
              { name: 'vendor-react', test: /node_modules[\\/](react|react-dom|react-router|react-router-dom|scheduler)[\\/]/ },
            ],
          },
          // Repère de la publication dans le nom des fichiers JS et CSS du BO :
          // un nom n'est jamais réutilisé par une autre publication. Un onglet
          // resté ouvert qui demande un fichier d'une version remplacée reçoit
          // index.html, gardé un an par le navigateur sous ce nom
          // (firebase.json) : sans ce repère, republier un contenu identique
          // (retour arrière) rendait ce nom à nouveau valide, et la page
          // restait cassée pour ce navigateur.
          chunkFileNames: (chunk) =>
            STABLE_CHUNKS.has(chunk.name) ? 'assets/[name]-[hash].js' : `assets/[name]-[hash]-${buildId}.js`,
          assetFileNames: (asset) =>
            asset.names.some((name) => name.endsWith('.css'))
              ? `assets/[name]-[hash]-${buildId}[extname]`
              : 'assets/[name]-[hash][extname]',
        },
      },
    },
  }
})
