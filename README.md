# API Multi-Tenant com Controle de Acesso Rígido

Projeto de portfólio para estudar **backend, autenticação, autorização e isolamento de dados** em um cenário logístico. Uma mesma API atende vários clientes (tenants), sem que o usuário escolha livremente quais dados acessar.

O domínio inclui cadastro de motoristas, entregas, acompanhamento de status e indicadores. Gerentes visualizam a operação do próprio tenant; motoristas visualizam somente suas entregas. Este é um projeto de estudo, sem vínculo com sistemas ou dados de empregadores.

## Stack

- Node.js 20+ e TypeScript
- NestJS 11, Passport e JWT (HS256)
- PostgreSQL 17 e TypeORM com migrations
- Docker e Docker Compose
- Swagger, Jest, ESLint e Prettier

## Arquitetura e fluxo de uma requisição

    Cliente HTTP → JWT Guard → validação do usuário e tenant → Guard de permissões (RBAC)
                 → Controller/DTO → Service com escopo tenantId/driverId → TypeORM → PostgreSQL

O token validado determina o contexto; o perfil e o tenant são revalidados no banco. Os controllers recebem dados validados por DTOs, e os services aplicam regras de domínio antes de consultar ou alterar as entidades.

## Controles de segurança implementados

| Camada | Mecanismo |
| --- | --- |
| Autenticação | Guard JWT global; login e health check públicos |
| Sessão | Expiração, algoritmo fixo, emissor e audiência validados |
| Revogação | Usuário, cargo e tenant revalidados no banco a cada requisição |
| RBAC | Permissões centralizadas; ausência de permissão retorna 403 |
| Tenant | tenantId vem do JWT validado e delimita consultas de domínio |
| Motorista | Leituras exigem driverId igual ao usuário autenticado |
| Banco | FK composta evita associação de motorista de outro tenant |
| Imutabilidade | Triggers bloqueiam alterações de tenant_id de usuários e entregas |
| Entrada | DTOs com whitelist; propriedades desconhecidas rejeitadas |
| Credenciais | Bcrypt e exclusão da senha das respostas |
| Abuso | Rate limiting global e limite menor no login |

O modelo usa banco compartilhado com coluna discriminadora tenant_id; a adoção de Row-Level Security é uma melhoria futura.

## Perfis e permissões

| Recurso | Motorista | Gerente |
| --- | --- | --- |
| Próprio perfil | Leitura | Leitura |
| Usuários do tenant | — | Listar, consultar, criar motorista e atualizar |
| Entregas | Somente atribuídas a ele | Todas do tenant |
| Criar/editar entrega | — | Sim |
| Atualizar status | Próprias, seguindo o fluxo | Todas do tenant, seguindo o fluxo |
| Dashboard | Indicadores pessoais | Indicadores do tenant |

- Motorista: PENDING → IN_TRANSIT → DELIVERED.
- Gerente: PENDING → IN_TRANSIT ou CANCELLED; IN_TRANSIT → DELIVERED ou CANCELLED.
- Estados finalizados/cancelados são terminais. Uma entrega precisa ter motorista antes de entrar em trânsito.

## Como executar localmente

**Pré-requisitos:** Node.js 20+, npm, Docker com Compose e portas livres para banco e API.

Crie o arquivo de ambiente a partir de .env.example:

    # Linux/macOS
    cp .env.example .env
    # PowerShell
    Copy-Item .env.example .env

Configure as variáveis locais conforme .env.example: conexão PostgreSQL (DATABASE_URL e parâmetros do Compose), JWT_SECRET (segredo aleatório forte) e senhas de seed. Não versionar o .env nem usar credenciais de demonstração fora de ambiente local.

    docker compose up -d postgres
    npm ci
    npm run migration:run
    npm run seed
    npm run start:dev

Abra http://localhost:3000/api/v1/health e a documentação Swagger em http://localhost:3000/docs. Se a porta PostgreSQL estiver ocupada, ajuste POSTGRES_PORT e DATABASE_URL de forma consistente; API_PORT altera a porta externa da API no Compose.

O seed cria um tenant de demonstração (acme-logistica), um gerente e um motorista. Defina SEED_MANAGER_PASSWORD e SEED_DRIVER_PASSWORD com senhas de desenvolvimento escolhidas por você antes de executá-lo. Consulte src/database/seed.ts para os usuários de demonstração. O seed é uma ação explícita; o Compose executa migrations antes de iniciar a API quando API e banco sobem juntos com docker compose up --build. Use configuração adequada antes de qualquer ambiente não local.

## Exemplo de autenticação

    POST /api/v1/auth/login
    Content-Type: application/json

    {
      "tenantSlug": "acme-logistica",
      "email": "<email-do-usuario-de-demonstracao>",
      "password": "<senha-configurada-localmente>"
    }

Use o token retornado nas demais chamadas: Authorization: Bearer SEU_TOKEN. Não existe header X-Tenant-ID; o cliente não escolhe o tenant após autenticar.

## Rotas REST

Prefixo: /api/v1. Consulte o Swagger e o [guia de testes](./GUIA_DE_TESTES.md) para o roteiro de uso manual.

| Método | Rota | Acesso |
| --- | --- | --- |
| GET | /health | Público |
| POST | /auth/login | Público; limite de 5 tentativas/minuto |
| GET | /auth/me | Motorista/Gerente |
| GET | /dashboard | Resposta conforme perfil |
| GET | /deliveries | Escopo conforme perfil |
| GET | /deliveries/:id | Gerente ou motorista proprietário |
| POST | /deliveries | Gerente |
| PATCH | /deliveries/:id | Gerente; enquanto pendente |
| PATCH | /deliveries/:id/status | Regras conforme perfil |
| GET | /users | Gerente |
| GET | /users/:id | Gerente |
| POST | /users/drivers | Gerente |
| PATCH | /users/:id | Gerente |

Listagens aceitam page e limit (máximo 100). Entregas também aceitam status e driverId, sem ampliar o acesso de um motorista.

## Testes e build

    npm test -- --runInBand
    npm run build
    npm run lint
    npm run test:cov
    npm run migration:show
    npm run migration:revert

Os testes unitários incluem guard de permissões, serviço de entregas e validação do ambiente. São exercícios com dependências simuladas, não uma verificação de segurança de ponta a ponta com banco real.

**Verificação de 29/12/2026 (código cb0a865):** em Node.js 24, as 3 suítes passaram (12 testes) e o build NestJS foi bem-sucedido. Não foram executados lint, migrações, seed, banco real, Docker ou fluxo HTTP nesta revisão. Veja também [Guia prático de testes](./GUIA_DE_TESTES.md).

## Estrutura

    src/
    ├── auth/          # login e validação JWT
    ├── common/        # guards, decorators e RBAC
    ├── config/        # configuração e validação do ambiente
    ├── dashboard/     # indicadores por perfil
    ├── database/      # DataSource, migration e seed
    ├── deliveries/    # regras logísticas e isolamento
    ├── tenants/       # entidade do cliente
    └── users/         # administração dos usuários

## Decisões, limites e próximos passos

- synchronize desabilitado: alterações no schema usam migrations.
- Gerentes criam somente motoristas; criação de tenants/gerentes exige fluxo administrativo separado.
- Tokens antigos deixam de funcionar nas requisições após desativação do usuário/cargo/tenant, conforme revalidação no banco.
- Validar isolamento em testes de integração com PostgreSQL real, dois tenants e usuários dos dois perfis.
- Investigar concorrência, transações, observabilidade, auditoria de alterações e Row-Level Security.
- Revisar credenciais, TLS e configuração de implantação antes de uso produtivo. Não há deploy de produção validado aqui.
