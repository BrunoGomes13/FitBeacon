# FitBeacon Web

Painel administrativo responsivo para visão geral, mapas, manutenção do catálogo e relatórios. Implementado com React, Vite e TypeScript.

## Scripts

Execute na raiz:

| Comando | Descrição |
|---|---|
| `npm run dev --workspace @fitbeacon/web` | Vite de desenvolvimento |
| `npm run build --workspace @fitbeacon/web` | Typecheck de build e bundle de produção |
| `npm run typecheck --workspace @fitbeacon/web` | TypeScript sem emissão |
| `npm run lint --workspace @fitbeacon/web` | ESLint |

Vite configura host `0.0.0.0`, porta fixa `5173` e `strictPort`. O API URL precisa permitir a origem da página em `CORS_ORIGINS`.

## Variáveis

Copie `web/.env.example` para `web/.env` e ajuste localmente:

| Nome | Finalidade | Exemplo seguro | Obrigatória? |
|---|---|---|---|
| `VITE_API_URL` | Base da API REST | `http://localhost:3000/api/v1` | Não; fallback igual no cliente |

Não coloque segredos em variáveis `VITE_*`: são expostas ao bundle do navegador.

## Páginas e fluxos

| Rota | Conteúdo |
|---|---|
| `/login` | Autenticação administrativa |
| `/` | Dashboard/KPIs, gráficos, rankings, filtro de origem e inclusão de demo; atualização automática a cada 60 s |
| `/heatmap` | Mapa de calor área/hora |
| `/equipment` | CRUD de equipamento, associação de área/exercícios e beacon |
| `/areas` | CRUD de áreas |
| `/exercises` | CRUD de exercícios |
| `/reports` | Uso, filtros, ociosos, horário da academia e CSV |

As páginas administrativas são protegidas por `ProtectedRoute` e exigem `role=admin`. O fluxo de login envia credenciais para `POST /auth/login`; se a resposta pertencer a aluno, tokens são descartados e o acesso é recusado. Tokens ficam em memória/armazenamento de sessão definido pelo cliente, não em listas de alunos; renovação usa refresh token.

Indicadores e CSV excluem `isDemo` por padrão, incluem sessões `beacon` e `manual` por padrão, e permitem filtros explícitos. O fuso e horário de funcionamento configurados pela academia são usados em agrupamentos e ocupação. Detalhes das rotas em [api/README.md](../api/README.md).

## Estrutura e convenções

- `src/pages/`: páginas roteadas e lazy-loaded.
- `src/components/`: layout, formulários, filtros, gráficos e componentes comuns.
- `src/auth/`: contexto de sessão do administrador.
- `src/lib/`: cliente HTTP, tipos e formatação.
- `src/design/`: provider, tokens, resolução de tema e helpers de acessibilidade.
- O build de produção é gerado por Vite a partir de `src/main.tsx`.

Tema Claro/Escuro é salvo em localStorage. Um script em `index.html` aplica a preferência antes do bundle. O painel usa foco visível, `prefers-reduced-motion` e tokens CSS para cores/superfícies.

## Testes e documentação

Valide as alterações com `npm run typecheck --workspace @fitbeacon/web`, `npm run lint --workspace @fitbeacon/web` e `npm run build --workspace @fitbeacon/web`.

Leia [docs/TESTES.md](../docs/TESTES.md), [docs/ARQUITETURA.md](../docs/ARQUITETURA.md), [docs/SOLUCAO_DE_PROBLEMAS.md](../docs/SOLUCAO_DE_PROBLEMAS.md) e [docs/design/ESPECIFICACAO_VISUAL.md](../docs/design/ESPECIFICACAO_VISUAL.md).
