# SHECARD

Gerador de crachás corporativos com **editor visual por camadas**, PDF gerado no navegador e dados guardados no **Vercel (Postgres)** com histórico completo de versões.

## O que mudou na v2

| Antes | Agora |
| --- | --- |
| Google Planilhas + Apps Script | API própria (`/api`) + Postgres (Neon) na Vercel |
| Layout com sliders X/Y fixos | Editor com arrastar, redimensionar, girar, camadas, guias de alinhamento, desfazer/refazer |
| Campos fixos (nome, ASO) | Campos dinâmicos: qualquer `{{campo}}` usado no layout vira um campo no cadastro |
| Sem histórico | Cada alteração de crachá **e** de layout vira uma versão restaurável; exclusão vai para a lixeira |
| PDF por html2canvas (variava com a tela) | Mesmo renderizador no preview e no PDF, 300 dpi, tamanho de página configurável |
| Acesso aberto | Senha da equipe + nome do operador gravado no histórico |

## Telas

- **Gerar crachá** (`/`): cadastro, escolha do layout, preview ao vivo, PDF/impressão e importação do Excel (cole com ou sem cabeçalho).
- **Histórico** (`/historico`): busca, filtro por layout, PDF em lote, CSV, lixeira e linha do tempo com restauração de versões.
- **Editor de layout** (`/editor`): biblioteca de layouts da equipe, modelos prontos, textos com fontes, QR Code, foto, imagens e formas, formatos A4/A5/A6/CR80/personalizado, versões do layout.

## Publicar na Vercel

1. Envie esta pasta para um repositório no GitHub e importe o repositório na Vercel (Framework: *Other*; a pasta publicada é `public/`, configurada em `vercel.json`).
2. Em **Storage**, crie/conecte um banco **Neon (Postgres)**. A Vercel injeta `DATABASE_URL`. As tabelas são criadas sozinhas no primeiro acesso (`db/schema.sql`).
3. (Recomendado) Em **Storage**, crie um **Blob** para guardar fotos e logos. Sem ele, as imagens ficam dentro do banco.
4. Em **Settings → Environment Variables**, defina:
   - `SHECARD_PASSWORD`: senha da equipe (sem ela o site fica aberto).
   - `SESSION_SECRET`: texto longo e aleatório.
   - `BADGE_BASE_URL`: endereço base do QR Code (padrão: `https://dmos15.github.io/treinamentos-colaboradores/colaboradores/`).
5. Faça o deploy. Abra o site, entre com a senha e pronto: o primeiro layout (Corporativo) é criado automaticamente.

## Migrar os dados do Google Planilhas

```bash
node scripts/migrate-from-sheets.mjs <URL_/exec_do_Apps_Script> https://SEU-SITE.vercel.app "senha-da-equipe" "Seu Nome"
```

Layouts antigos são convertidos para o novo formato de camadas; os crachás mantêm nome, NOME_ARQUIVO, validade e foto. O Apps Script antigo só é lido, nunca alterado.

## Desenvolvimento local

```bash
npm run dev     # http://localhost:3000 — sem DATABASE_URL usa o arquivo dev/data.json
npm test        # testes do modelo de layout e da API
```

Para testar com o banco real, copie `.env.example` para `.env` e preencha `DATABASE_URL`.

## Estrutura

```text
public/            site estático (index, historico, editor, css, js, assets)
  js/renderer.js   desenha o crachá em canvas (preview, editor e PDF)
  js/layout-model.js  modelo de camadas, modelos prontos, campos dinâmicos
  js/pages/        lógica de cada tela
api/               funções serverless (badges, layouts, upload, auth, stats, health)
  _lib/store-pg.js    armazenamento Postgres   |  store-mem.js: modo local/testes
db/schema.sql      tabelas (layouts, layout_versions, badges, badge_versions)
scripts/           migração do Google Sheets
tests/             testes automáticos
```

## Identidade visual

As cores e a tipografia ficam nos tokens no início de `public/css/app.css` (`:root` e `[data-theme='dark']`), então ajustar o site ao guia de identidade corporativa é uma troca de variáveis. As cores iniciais dos crachás ficam em `BRAND` (`public/js/layout-model.js`).

## Observações

- O layout usado por um crachá é buscado pelo `layoutId`; para reproduzir um crachá antigo exatamente, restaure a versão do layout em **Editor → Versões**.
- A proteção por senha é única para a equipe. Para controle por usuário, o próximo passo natural é SSO (Microsoft Entra) na Vercel.
