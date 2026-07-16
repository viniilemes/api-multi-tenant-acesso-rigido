# API Multi-Tenant com Controle de Acesso Rígido

Back-end para uma operação logística com autenticação JWT, RBAC e isolamento de dados por
cliente. A mesma rota responde de acordo com o perfil autenticado: gerentes enxergam a operação
do tenant; motoristas enxergam somente as entregas atribuídas a eles.

## Stack

- Node.js 20+
- NestJS 11
- PostgreSQL 17
- TypeORM com migrations
- Passport e JWT (HS256)
- Jest, ESLint e Prettier
- Docker e Docker Compose

## Controles de segurança

| Camada        | Garantia                                                                       |
| ------------- | ------------------------------------------------------------------------------ |
| Autenticação  | Guard JWT global; apenas login e health check são públicos                     |
| Sessão        | Token curto, algoritmo fixo, emissor e audiência validados                     |
| Revogação     | Usuário, cargo e tenant são revalidados no banco a cada request                |
| RBAC          | Matriz central de permissões; ausência de permissão retorna `403`              |
| Tenant        | `tenantId` vem apenas do JWT validado e entra em todas as consultas de domínio |
| Motorista     | Leituras também exigem `driverId` igual ao usuário autenticado                 |
| Banco         | FK composta impede associar motorista de outro tenant                          |
| Imutabilidade | Triggers bloqueiam alteração do `tenant_id` de usuários e entregas             |
| Entrada       | DTOs com whitelist; propriedades desconhecidas são rejeitadas                  |
| Credenciais   | Bcrypt com custo 12; senha nunca é serializada                                 |
| Abuso         | Rate limit global e limite mais restrito no login                              |

O projeto usa o modelo de banco compartilhado com coluna discriminadora (`tenant_id`). Esse modelo
permite adicionar tenants sem criar novos schemas e mantém índices compostos apropriados. Em uma
evolução para requisitos regulatórios, a camada atual também pode ser complementada com PostgreSQL
Row-Level Security usando uma transação por request.

## Perfis e permissões

| Recurso              | Motorista                  | Gerente                                        |
| -------------------- | -------------------------- | ---------------------------------------------- |
| Próprio perfil       | Leitura                    | Leitura                                        |
| Usuários do tenant   | —                          | Listar, consultar, criar motorista e atualizar |
| Entregas             | Somente atribuídas a ele   | Todas do tenant                                |
| Criar/editar entrega | —                          | Sim                                            |
| Atualizar status     | Próprias, seguindo o fluxo | Todas, seguindo o fluxo                        |
| Dashboard            | Indicadores pessoais       | Indicadores do tenant                          |

Fluxos válidos de status:

- Motorista: `PENDING → IN_TRANSIT → DELIVERED`.
- Gerente: `PENDING → IN_TRANSIT | CANCELLED` e
  `IN_TRANSIT → DELIVERED | CANCELLED`.

Entregas finalizadas ou canceladas são terminais. Uma entrega precisa ter motorista antes de entrar
em trânsito.

## Como executar

Crie o arquivo de ambiente:

```powershell
Copy-Item .env.example .env
```

Troque obrigatoriamente o `JWT_SECRET` fora do ambiente local. Depois, inicie o PostgreSQL e prepare
o banco:

```powershell
docker compose up -d postgres
npm install
npm run migration:run
npm run seed
npm run start:dev
```

Se a porta `5432` já estiver ocupada, use outra porta tanto no Compose quanto na URL, por exemplo
`POSTGRES_PORT=35432` e
`DATABASE_URL=postgresql://postgres:postgres@localhost:35432/logistics`.
Para mudar apenas a porta exposta pela API no Compose, defina `API_PORT`.

A API ficará em `http://localhost:3000/api/v1` e o Swagger em
`http://localhost:3000/docs`.

O seed é idempotente e cria os seguintes acessos de demonstração:

| Tenant           | Perfil    | E-mail               | Senha padrão  |
| ---------------- | --------- | -------------------- | ------------- |
| `acme-logistica` | Gerente   | `gerente@acme.com`   | `Manager@123` |
| `acme-logistica` | Motorista | `motorista@acme.com` | `Driver@123`  |

As senhas podem ser substituídas por `SEED_MANAGER_PASSWORD` e `SEED_DRIVER_PASSWORD`. Em produção,
a senha de gerente é obrigatória e não possui fallback.

Para subir API e banco juntos, defina um segredo forte e execute:

```powershell
$env:JWT_SECRET = 'substitua-por-um-segredo-aleatorio-com-32-ou-mais-caracteres'
docker compose up --build
```

O Compose executa migrations antes de iniciar a API. O seed permanece uma ação explícita.

## Exemplo de autenticação

```http
POST /api/v1/auth/login
Content-Type: application/json

{
  "tenantSlug": "acme-logistica",
  "email": "gerente@acme.com",
  "password": "Manager@123"
}
```

Use o token retornado nas demais chamadas:

```http
Authorization: Bearer <accessToken>
```

Não existe header `X-Tenant-ID`: o cliente não escolhe o tenant após autenticar.

## Rotas

Todas as rotas abaixo usam o prefixo `/api/v1`.

| Método  | Rota                     | Acesso                             |
| ------- | ------------------------ | ---------------------------------- |
| `GET`   | `/health`                | Público                            |
| `POST`  | `/auth/login`            | Público, 5 tentativas/minuto       |
| `GET`   | `/auth/me`               | Motorista/Gerente                  |
| `GET`   | `/dashboard`             | Resposta dinâmica por perfil       |
| `GET`   | `/deliveries`            | Escopo dinâmico por perfil         |
| `GET`   | `/deliveries/:id`        | Gerente ou motorista proprietário  |
| `POST`  | `/deliveries`            | Gerente                            |
| `PATCH` | `/deliveries/:id`        | Gerente; somente enquanto pendente |
| `PATCH` | `/deliveries/:id/status` | Regras dinâmicas por perfil        |
| `GET`   | `/users`                 | Gerente                            |
| `GET`   | `/users/:id`             | Gerente                            |
| `POST`  | `/users/drivers`         | Gerente                            |
| `PATCH` | `/users/:id`             | Gerente                            |

As listagens aceitam `page` e `limit` (máximo 100). Entregas também aceitam `status` e `driverId`;
o filtro `driverId` nunca amplia o acesso de um motorista.

## Scripts

```bash
npm run build             # compila para dist/
npm run lint              # análise estática
npm test -- --runInBand   # testes unitários
npm run test:cov          # cobertura
npm run migration:show   # estado das migrations
npm run migration:revert # reverte a última migration
```

Os testes cobrem autorização por perfil, permissões alternativas, escopo `tenantId + id`,
propriedade da entrega, validação de motorista no mesmo tenant e transições de status.

Para uma explicação do propósito do projeto e um roteiro completo de uso manual, consulte o
[Guia prático de testes](./GUIA_DE_TESTES.md).

## Estrutura

```text
src/
├── auth/          # login, emissão e validação JWT
├── common/        # guards, decorators, RBAC e contratos compartilhados
├── config/        # configuração e validação do ambiente
├── dashboard/     # resposta dinâmica por cargo
├── database/      # DataSource, migration e seed
├── deliveries/    # regras logísticas e isolamento de acesso
├── tenants/       # entidade raiz do cliente
└── users/         # motoristas, gerentes e administração do tenant
```

## Decisões de arquitetura

- `synchronize` fica desabilitado; mudanças de schema passam por migration.
- A API não expõe criação pública de tenant ou gerente. Esse provisionamento deve ficar em um fluxo
  administrativo separado, reduzindo a superfície para escalada de privilégio.
- Gerentes criam somente motoristas. Cargos não podem ser alterados pelos endpoints públicos.
- Quando um cargo, usuário ou tenant é desativado, tokens antigos deixam de funcionar no request
  seguinte porque a estratégia JWT consulta o estado atual no banco.
