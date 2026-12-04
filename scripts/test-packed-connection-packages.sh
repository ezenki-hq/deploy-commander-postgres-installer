#!/usr/bin/env bash
set -euo pipefail

repo_root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
artifacts="${1:-$repo_root/packages/artifacts}"
baseline="0787c5bbc2901c7ed56e907dff68e7248be3df90"
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT

core="$artifacts/ezenki-deploy-commander-postgres-connection-core-0.1.0.tgz"
for framework in react vue svelte angular; do
  adapter="$artifacts/ezenki-deploy-commander-postgres-connection-$framework-0.1.0.tgz"
  fixture="$tmp/$framework"
  mkdir -p "$fixture/src"
  cd "$fixture"
  npm init --yes >/dev/null
  case "$framework" in
    react)
      npm install --package-lock-only --no-audit --no-fund \
        "$core" "$adapter" \
        react@^19 react-dom@^19 @types/react@^19 @types/react-dom@^19 \
        typescript@~5.9 vite@^6 @vitejs/plugin-react@^5 vitest@^5 jsdom@^26 \
        @testing-library/react@^16 @testing-library/user-event@^14 \
        @ezenki/deploy-commander-manager-sdk-react@^1.0.0 \
        @ezenki/deploy-commander-installer-interface@^0.8.1
      npm ci --no-audit --no-fund
      cat >index.html <<'HTML'
<div id="root"></div><script type="module" src="/src/main.tsx"></script>
HTML
      cat >src/main.tsx <<'TSX'
import { createRoot } from 'react-dom/client';
import type { Wire } from '@ezenki/deploy-commander-installer-interface';
import { PostgresConnectionBlock } from '@ezenki/deploy-commander-postgres-connection-react';
import '@ezenki/deploy-commander-manager-sdk-react/styles.css';
createRoot(document.getElementById('root')!).render(<PostgresConnectionBlock wire={{} as Wire} data={{connectionIds:[]}} onDataChange={()=>{}} request="prompt"/>);
TSX
      cat >tsconfig.json <<'JSON'
{"compilerOptions":{"target":"ES2022","module":"ESNext","moduleResolution":"Bundler","jsx":"react-jsx","strict":true,"skipLibCheck":true,"noEmit":true,"types":["react","react-dom"]},"include":["src"]}
JSON
      npx tsc -p tsconfig.json
      npx vite build

      git -C "$repo_root" archive "$baseline" postgres-interface | tar -x -C "$fixture"
      mkdir -p packages/connection-react/src
      cp "$repo_root/packages/connection-react/src/connectionBlock.integration.test.tsx" \
        packages/connection-react/src/connectionBlock.integration.test.tsx
      cat >vite.config.ts <<'VITE'
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [react()],
  resolve: { dedupe: ['react', 'react-dom'] },
  test: { environment: 'jsdom' },
});
VITE
      npx vitest run packages/connection-react/src/connectionBlock.integration.test.tsx \
        -t 'round-trips a fixed database|collects a database in the block prompt|lets PostgreSQL configure the database and generated login'
      ;;
    vue)
      npm install --no-audit --no-fund "$core" "$adapter" vue@^3.5 @vitejs/plugin-vue@^5 vite@^6 vue-tsc@^2 typescript@~5.9 @ezenki/deploy-commander-manager-sdk-vue@^1.0.0 @ezenki/deploy-commander-installer-interface@^0.8.1
      cat >index.html <<'HTML'
<div id="app"></div><script type="module" src="/src/main.ts"></script>
HTML
      cat >src/main.ts <<'TS'
import { createApp, h } from 'vue';
import type { Wire } from '@ezenki/deploy-commander-installer-interface';
import { PostgresConnectionBlock } from '@ezenki/deploy-commander-postgres-connection-vue';
import '@ezenki/deploy-commander-manager-sdk-vue/styles.css';
createApp({render:()=>h(PostgresConnectionBlock,{wire:{} as Wire,data:{connectionIds:[]},onDataChange:()=>{},})}).mount('#app');
TS
      cat >vite.config.ts <<'TS'
import {defineConfig} from 'vite';import vue from '@vitejs/plugin-vue';export default defineConfig({plugins:[vue()]});
TS
      cat >tsconfig.json <<'JSON'
{"compilerOptions":{"target":"ES2022","module":"ESNext","moduleResolution":"Bundler","strict":true,"skipLibCheck":true,"noEmit":true},"include":["src/**/*.ts","src/**/*.vue"]}
JSON
      npx vue-tsc -p tsconfig.json
      npx vite build
      ;;
    svelte)
      npm install --no-audit --no-fund "$core" "$adapter" svelte@^5.20 @sveltejs/vite-plugin-svelte@^5 vite@^6 typescript@~5.9 @ezenki/deploy-commander-manager-sdk-svelte@^1.0.0 @ezenki/deploy-commander-installer-interface@^0.8.1
      npm pkg set type=module
      cat >index.html <<'HTML'
<div id="app"></div><script type="module" src="/src/main.ts"></script>
HTML
      cat >src/App.svelte <<'SVELTE'
<script lang="ts">
  import type { Wire } from '@ezenki/deploy-commander-installer-interface';
  import { PostgresConnectionBlock } from '@ezenki/deploy-commander-postgres-connection-svelte';
  let data = $state({connectionIds: [] as string[]});
</script>
<PostgresConnectionBlock wire={{} as Wire} {data} onDataChange={(next)=>data=next} settings={{mode:'simple',database:'orders'}} />
SVELTE
      cat >src/main.ts <<'TS'
import { mount } from 'svelte';
import App from './App.svelte';
import '@ezenki/deploy-commander-manager-sdk-svelte/styles.css';
mount(App,{target:document.getElementById('app')!});
TS
      cat >vite.config.ts <<'TS'
import {defineConfig} from 'vite';import {svelte} from '@sveltejs/vite-plugin-svelte';export default defineConfig({plugins:[svelte()]});
TS
      npx vite build
      ;;
    angular)
      npm install --no-audit --no-fund "$core" "$adapter" @angular/common@^21 @angular/core@^21 @angular/compiler@^21 @angular/compiler-cli@^21 typescript@~5.9 rxjs tslib zone.js @ezenki/deploy-commander-manager-sdk-angular@^1.0.0 @ezenki/deploy-commander-installer-interface@^0.8.1
      cat >src/angular.d.ts <<'DTS'
declare module '@ezenki/deploy-commander-manager-sdk-angular/styles.css';
DTS
      cat >src/consumer.ts <<'TS'
import '@ezenki/deploy-commander-manager-sdk-angular/styles.css';
import {Component} from '@angular/core';
import type {Wire} from '@ezenki/deploy-commander-installer-interface';
import {PostgresConnectionBlock} from '@ezenki/deploy-commander-postgres-connection-angular';
@Component({standalone:true,imports:[PostgresConnectionBlock],template:'<dc-postgres-connection-block [wire]="wire" [data]="data" (dataChange)="data=$event" />'})
export class Consumer {wire!:Wire;data:{connectionIds:readonly string[]}={connectionIds:[]};}
TS
      cat >tsconfig.json <<'JSON'
{"compilerOptions":{"target":"ES2022","module":"ES2022","moduleResolution":"Bundler","strict":true,"skipLibCheck":true,"experimentalDecorators":true,"outDir":"dist"},"angularCompilerOptions":{"compilationMode":"full","strictTemplates":true},"include":["src/**/*.ts"]}
JSON
      npx ngc -p tsconfig.json
      ;;
  esac
  printf 'Packed %s consumer build passed\n' "$framework"
done
