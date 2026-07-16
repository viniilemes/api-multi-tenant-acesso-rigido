# Guia prático de testes

Este documento explica o propósito da API e apresenta um roteiro reproduzível para utilizá-la como
uma operação logística real. Os exemplos foram escritos para PowerShell, mas todas as chamadas
também podem ser executadas pelo Swagger em `http://localhost:3000/docs`.

## 1. O problema que o projeto resolve

Imagine uma plataforma logística usada por várias empresas. Cada empresa é um **tenant** e possui
usuários, motoristas e entregas próprios. Os dados da empresa ACME nunca podem aparecer para a
empresa Beta, mesmo que alguém descubra o UUID de uma entrega.

Dentro de cada tenant também existem níveis de acesso diferentes:

- **Gerente:** administra motoristas, cria entregas, consulta toda a operação do tenant e altera
  entregas.
- **Motorista:** consulta somente as entregas atribuídas a ele e avança o status dessas entregas.

O projeto protege três fronteiras:

| Fronteira            | Exemplo de ataque bloqueado                         | Resultado esperado |
| -------------------- | --------------------------------------------------- | ------------------ |
| Autenticação         | Chamar uma rota sem JWT ou com token adulterado     | `401 Unauthorized` |
| Acesso vertical      | Motorista tentar criar entrega ou usuário           | `403 Forbidden`    |
| Acesso horizontal    | Motorista tentar abrir a entrega de outro motorista | `404 Not Found`    |
| Acesso entre tenants | Usuário da Beta tentar abrir uma entrega da ACME    | `404 Not Found`    |

O `tenantId` não é aceito em headers ou parâmetros. Ele é obtido do JWT assinado e revalidado no
banco a cada request. Assim, o cliente não consegue trocar de empresa alterando a requisição.

## 2. Como uma requisição é autorizada

O fluxo de uma chamada protegida é:

1. O cliente envia `Authorization: Bearer <token>`.
2. A assinatura, validade, emissor e audiência do JWT são verificados.
3. A API consulta o usuário e o tenant no banco.
4. Usuário desativado, tenant desativado ou cargo alterado invalida o token antigo.
5. O RBAC verifica se o cargo possui a permissão exigida pela rota.
6. O serviço consulta os dados combinando o recurso com o `tenantId` autenticado.
7. Para motoristas, a consulta também exige que `driverId` seja o usuário autenticado.

Essa diferença ajuda a interpretar os códigos de resposta:

- `401`: não existe uma identidade autenticada válida.
- `403`: a identidade é válida, mas o cargo não pode executar a operação.
- `404`: o recurso não existe **dentro do escopo que o usuário pode enxergar**. A API não confirma
  a existência de dados protegidos fora desse escopo.
- `409`: a operação conflita com o estado atual, por exemplo uma transição de status inválida.

## 3. Preparação do ambiente

### 3.1 Requisitos

- Node.js 20 ou superior.
- Docker Desktop com Docker Compose.
- PowerShell.

### 3.2 Configuração e inicialização

Na raiz do projeto, execute:

```powershell
Copy-Item .env.example .env
npm install
docker compose up -d postgres
npm run migration:run
npm run seed
npm run start:dev
```

Mantenha o último terminal aberto. A API deve estar disponível em:

```text
http://localhost:3000/api/v1
```

Se a porta `5432` já estiver ocupada, altere no `.env`:

```dotenv
POSTGRES_PORT=35432
DATABASE_URL=postgresql://postgres:postgres@localhost:35432/logistics
```

Recrie somente o container do banco depois da mudança:

```powershell
docker compose up -d --force-recreate postgres
```

### 3.3 Dados criados pelo seed

| Tenant           | Cargo     | E-mail               | Senha         |
| ---------------- | --------- | -------------------- | ------------- |
| `acme-logistica` | Gerente   | `gerente@acme.com`   | `Manager@123` |
| `acme-logistica` | Motorista | `motorista@acme.com` | `Driver@123`  |

O seed também cria uma entrega pendente para o motorista.

## 4. Caminho rápido pelo Swagger

Para conhecer a API visualmente:

1. Abra `http://localhost:3000/docs`.
2. Execute `POST /api/v1/auth/login` com o gerente do seed.
3. Copie somente o valor de `accessToken`.
4. Clique em **Authorize** e informe o token.
5. Teste `GET /api/v1/dashboard` e `GET /api/v1/deliveries`.
6. Faça login como motorista, substitua o token no **Authorize** e repita as chamadas.
7. Ainda como motorista, tente `POST /api/v1/deliveries` e confirme o retorno `403`.

O dashboard do gerente retorna indicadores do tenant, enquanto o dashboard do motorista retorna
somente os indicadores e a próxima entrega dele.

## 5. Preparação das variáveis para os testes

Abra outro PowerShell na raiz do projeto e configure:

```powershell
$baseUrl = 'http://localhost:3000/api/v1'
$stamp = [DateTimeOffset]::UtcNow.ToUnixTimeSeconds()
```

O `$stamp` torna e-mails e códigos de rastreio únicos, permitindo repetir o roteiro.

## 6. Roteiro prático de testes

### T01 — Health check

Objetivo: confirmar que a API está executando e consegue consultar o PostgreSQL.

```powershell
Invoke-RestMethod "$baseUrl/health"
```

Resultado esperado:

```text
status   : ok
database : up
```

Se a API estiver ligada, mas o banco estiver indisponível, essa chamada retorna erro `500`.

### T02 — Login do gerente

Objetivo: autenticar dentro do tenant ACME e guardar o JWT.

```powershell
$managerLogin = Invoke-RestMethod `
  -Method Post `
  -Uri "$baseUrl/auth/login" `
  -ContentType 'application/json' `
  -Body (@{
    tenantSlug = 'acme-logistica'
    email = 'gerente@acme.com'
    password = 'Manager@123'
  } | ConvertTo-Json)

$managerHeaders = @{
  Authorization = "Bearer $($managerLogin.accessToken)"
}

$managerLogin.user
```

Resultado esperado: `role` igual a `MANAGER` e `tenantSlug` igual a `acme-logistica`.

### T03 — Login do motorista

Objetivo: obter uma segunda identidade com permissões mais restritas.

```powershell
$driverLogin = Invoke-RestMethod `
  -Method Post `
  -Uri "$baseUrl/auth/login" `
  -ContentType 'application/json' `
  -Body (@{
    tenantSlug = 'acme-logistica'
    email = 'motorista@acme.com'
    password = 'Driver@123'
  } | ConvertTo-Json)

$driverHeaders = @{
  Authorization = "Bearer $($driverLogin.accessToken)"
}

$driverLogin.user
```

Resultado esperado: `role` igual a `DRIVER`.

### T04 — Credenciais inválidas não revelam o motivo

Objetivo: confirmar que a API não informa se o tenant, e-mail ou senha estava errado.

```powershell
try {
  Invoke-RestMethod `
    -Method Post `
    -Uri "$baseUrl/auth/login" `
    -ContentType 'application/json' `
    -Body (@{
      tenantSlug = 'tenant-inexistente'
      email = 'ninguem@example.com'
      password = 'Senha@123'
    } | ConvertTo-Json)
} catch {
  [int]$_.Exception.Response.StatusCode
  $_.ErrorDetails.Message
}
```

Resultado esperado: status `401` e mensagem genérica `Credenciais inválidas`.

### T05 — Rota protegida sem token

Objetivo: verificar o guard JWT global.

```powershell
try {
  Invoke-RestMethod "$baseUrl/deliveries"
} catch {
  [int]$_.Exception.Response.StatusCode
}
```

Resultado esperado: `401`.

### T06 — Resposta dinâmica do dashboard

Objetivo: observar a mesma rota retornando conteúdo adequado a cada cargo.

```powershell
$managerDashboard = Invoke-RestMethod "$baseUrl/dashboard" -Headers $managerHeaders
$driverDashboard = Invoke-RestMethod "$baseUrl/dashboard" -Headers $driverHeaders

$managerDashboard
$driverDashboard
```

Resultados esperados:

- Gerente: `profile = MANAGER`, `totalDeliveries`, `activeDrivers` e
  `unassignedDeliveries`.
- Motorista: `profile = DRIVER`, `assignedDeliveries` e `nextDelivery`.

### T07 — Gerente cria um novo motorista

Objetivo: testar uma operação administrativa permitida somente ao gerente.

```powershell
$secondDriver = Invoke-RestMethod `
  -Method Post `
  -Uri "$baseUrl/users/drivers" `
  -Headers $managerHeaders `
  -ContentType 'application/json' `
  -Body (@{
    fullName = 'Motorista de Teste'
    email = "test.driver.$stamp@acme.com"
    password = 'TestDriver@123'
  } | ConvertTo-Json)

$secondDriver
```

Resultado esperado: usuário com `role = DRIVER` e `tenantId` igual ao dos demais usuários da ACME.
O campo `passwordHash` nunca deve aparecer na resposta.

### T08 — Motorista não pode criar usuários

Objetivo: testar bloqueio de acesso vertical pelo RBAC.

```powershell
try {
  Invoke-RestMethod `
    -Method Post `
    -Uri "$baseUrl/users/drivers" `
    -Headers $driverHeaders `
    -ContentType 'application/json' `
    -Body (@{
      fullName = 'Tentativa Indevida'
      email = "blocked.$stamp@acme.com"
      password = 'Blocked@123'
    } | ConvertTo-Json)
} catch {
  [int]$_.Exception.Response.StatusCode
  $_.ErrorDetails.Message
}
```

Resultado esperado: `403`.

### T09 — Gerente cria e atribui uma entrega

Objetivo: simular o gerente despachando uma carga para o motorista principal.

```powershell
$delivery = Invoke-RestMethod `
  -Method Post `
  -Uri "$baseUrl/deliveries" `
  -Headers $managerHeaders `
  -ContentType 'application/json' `
  -Body (@{
    trackingCode = "TEST-$stamp"
    origin = 'Centro de Distribuição - São Paulo/SP'
    destination = 'Cliente - Santos/SP'
    scheduledAt = (Get-Date).AddDays(1).ToUniversalTime().ToString('o')
    driverId = $driverLogin.user.id
  } | ConvertTo-Json)

$delivery
```

Resultado esperado: status inicial `PENDING`, `driverId` igual ao motorista autenticado e
`trackingCode` convertido para maiúsculas.

### T10 — A listagem muda conforme o perfil

Objetivo: comprovar que o gerente enxerga o tenant e o motorista enxerga apenas seu trabalho.

```powershell
$managerDeliveries = Invoke-RestMethod `
  "$baseUrl/deliveries?page=1&limit=20" `
  -Headers $managerHeaders

$driverDeliveries = Invoke-RestMethod `
  "$baseUrl/deliveries?page=1&limit=20" `
  -Headers $driverHeaders

@{
  managerTotal = $managerDeliveries.meta.total
  driverTotal = $driverDeliveries.meta.total
  driverOnlyOwnDeliveries = @(
    $driverDeliveries.data | Where-Object { $_.driverId -ne $driverLogin.user.id }
  ).Count -eq 0
}
```

Resultado esperado: `driverOnlyOwnDeliveries = True`. É normal o gerente possuir um total maior.

### T11 — Motorista não pode acessar a entrega de outro motorista

Objetivo: testar o bloqueio de acesso horizontal dentro do mesmo tenant.

Primeiro, crie uma entrega atribuída ao segundo motorista:

```powershell
$otherDelivery = Invoke-RestMethod `
  -Method Post `
  -Uri "$baseUrl/deliveries" `
  -Headers $managerHeaders `
  -ContentType 'application/json' `
  -Body (@{
    trackingCode = "OTHER-$stamp"
    origin = 'São Paulo/SP'
    destination = 'Rio de Janeiro/RJ'
    scheduledAt = (Get-Date).AddDays(2).ToUniversalTime().ToString('o')
    driverId = $secondDriver.id
  } | ConvertTo-Json)
```

Agora tente abri-la usando o token do primeiro motorista:

```powershell
try {
  Invoke-RestMethod `
    "$baseUrl/deliveries/$($otherDelivery.id)" `
    -Headers $driverHeaders
} catch {
  [int]$_.Exception.Response.StatusCode
}
```

Resultado esperado: `404`. A entrega existe, mas está fora do escopo do primeiro motorista.

### T12 — Motorista não pode criar entrega

Objetivo: testar outra permissão exclusiva do gerente.

```powershell
try {
  Invoke-RestMethod `
    -Method Post `
    -Uri "$baseUrl/deliveries" `
    -Headers $driverHeaders `
    -ContentType 'application/json' `
    -Body (@{
      trackingCode = "BLOCKED-$stamp"
      origin = 'Origem'
      destination = 'Destino'
      scheduledAt = (Get-Date).AddDays(1).ToUniversalTime().ToString('o')
    } | ConvertTo-Json)
} catch {
  [int]$_.Exception.Response.StatusCode
}
```

Resultado esperado: `403`.

### T13 — Transição inválida de status

Objetivo: confirmar que o motorista não consegue pular etapas.

```powershell
try {
  Invoke-RestMethod `
    -Method Patch `
    -Uri "$baseUrl/deliveries/$($delivery.id)/status" `
    -Headers $driverHeaders `
    -ContentType 'application/json' `
    -Body (@{ status = 'DELIVERED' } | ConvertTo-Json)
} catch {
  [int]$_.Exception.Response.StatusCode
  $_.ErrorDetails.Message
}
```

Resultado esperado: `409`, pois uma entrega `PENDING` precisa passar por `IN_TRANSIT`.

### T14 — Fluxo válido de uma entrega

Objetivo: executar o ciclo operacional permitido ao motorista.

```powershell
$inTransit = Invoke-RestMethod `
  -Method Patch `
  -Uri "$baseUrl/deliveries/$($delivery.id)/status" `
  -Headers $driverHeaders `
  -ContentType 'application/json' `
  -Body (@{ status = 'IN_TRANSIT' } | ConvertTo-Json)

$delivered = Invoke-RestMethod `
  -Method Patch `
  -Uri "$baseUrl/deliveries/$($delivery.id)/status" `
  -Headers $driverHeaders `
  -ContentType 'application/json' `
  -Body (@{ status = 'DELIVERED' } | ConvertTo-Json)

$delivered | Select-Object trackingCode, status, deliveredAt
```

Resultado esperado: status final `DELIVERED` e `deliveredAt` preenchido.

### T15 — Entrega finalizada não pode ser editada

Objetivo: confirmar a consistência do estado logístico.

```powershell
try {
  Invoke-RestMethod `
    -Method Patch `
    -Uri "$baseUrl/deliveries/$($delivery.id)" `
    -Headers $managerHeaders `
    -ContentType 'application/json' `
    -Body (@{ destination = 'Destino alterado indevidamente' } | ConvertTo-Json)
} catch {
  [int]$_.Exception.Response.StatusCode
}
```

Resultado esperado: `409`. Somente entregas pendentes podem ter origem, destino, data ou motorista
alterados.

### T16 — Propriedades desconhecidas são rejeitadas

Objetivo: testar a whitelist global dos DTOs.

```powershell
try {
  Invoke-RestMethod `
    -Method Post `
    -Uri "$baseUrl/deliveries" `
    -Headers $managerHeaders `
    -ContentType 'application/json' `
    -Body (@{
      trackingCode = "UNKNOWN-$stamp"
      origin = 'Origem'
      destination = 'Destino'
      scheduledAt = (Get-Date).AddDays(1).ToUniversalTime().ToString('o')
      tenantId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
    } | ConvertTo-Json)
} catch {
  [int]$_.Exception.Response.StatusCode
  $_.ErrorDetails.Message
}
```

Resultado esperado: `400`. O campo indevido `tenantId` é rejeitado, não ignorado.

## 7. Teste opcional com dois tenants

Este teste comprova na prática que conhecer um UUID de outro tenant não concede acesso. Como a API
deliberadamente não oferece criação pública de tenants ou gerentes, o tenant Beta será provisionado
diretamente no banco, simulando um fluxo administrativo interno.

### 7.1 Criar o tenant Beta

Com o PostgreSQL do Compose em execução:

```powershell
$betaHash = node -e "require('bcrypt').hash('BetaManager@123', 12).then(console.log)"
$betaHash = $betaHash.Trim()

$sql = @"
INSERT INTO tenants (slug, name)
VALUES ('beta-logistica', 'Beta Logística')
ON CONFLICT (slug) DO UPDATE SET name = EXCLUDED.name, is_active = true;

INSERT INTO users (tenant_id, email, password_hash, full_name, role, is_active)
SELECT id, 'gerente@beta.com', '$betaHash', 'Gerente Beta', 'MANAGER', true
FROM tenants
WHERE slug = 'beta-logistica'
ON CONFLICT (tenant_id, email)
DO UPDATE SET password_hash = EXCLUDED.password_hash, is_active = true;
"@

$sql | docker compose exec -T postgres `
  psql -U postgres -d logistics -v ON_ERROR_STOP=1
```

### 7.2 Autenticar como Beta

```powershell
$betaLogin = Invoke-RestMethod `
  -Method Post `
  -Uri "$baseUrl/auth/login" `
  -ContentType 'application/json' `
  -Body (@{
    tenantSlug = 'beta-logistica'
    email = 'gerente@beta.com'
    password = 'BetaManager@123'
  } | ConvertTo-Json)

$betaHeaders = @{
  Authorization = "Bearer $($betaLogin.accessToken)"
}
```

### 7.3 Tentar abrir a entrega da ACME

Use o ID da entrega criada no teste T09:

```powershell
try {
  Invoke-RestMethod `
    "$baseUrl/deliveries/$($delivery.id)" `
    -Headers $betaHeaders
} catch {
  [int]$_.Exception.Response.StatusCode
}
```

Resultado esperado: `404`. O UUID é válido e a entrega existe, mas a consulta combina o ID com o
`tenantId` da Beta.

Também é possível comparar os dashboards:

```powershell
Invoke-RestMethod "$baseUrl/dashboard" -Headers $managerHeaders
Invoke-RestMethod "$baseUrl/dashboard" -Headers $betaHeaders
```

Os totais são independentes.

## 8. Testes automatizados

Execute toda a validação local:

```powershell
npm run lint
npm test -- --runInBand
npm run build
npm audit --omit=dev
```

Resultado esperado:

- ESLint sem erros.
- 3 suítes e 12 testes aprovados.
- Build NestJS concluído.
- Nenhuma vulnerabilidade conhecida nas dependências de produção.

As suítes cobrem:

| Arquivo                      | Cobertura principal                                                    |
| ---------------------------- | ---------------------------------------------------------------------- |
| `permissions.guard.spec.ts`  | Permissões de gerente, bloqueio de motorista e permissões alternativas |
| `deliveries.service.spec.ts` | Escopo por tenant, propriedade do motorista e fluxo de status          |
| `env.validation.spec.ts`     | Rejeição de segredo JWT curto e banco fora do PostgreSQL               |

Para gerar o relatório HTML de cobertura:

```powershell
npm run test:cov
```

Abra `coverage/lcov-report/index.html` no navegador.

## 9. Matriz de aceite

Use esta tabela como checklist de demonstração ou avaliação técnica:

| ID  | Cenário                           | Esperado                                 |
| --- | --------------------------------- | ---------------------------------------- |
| T01 | Health check com banco disponível | `200`, `status=ok`                       |
| T02 | Login do gerente                  | `200`, JWT e `role=MANAGER`              |
| T03 | Login do motorista                | `200`, JWT e `role=DRIVER`               |
| T04 | Login inválido                    | `401`, mensagem genérica                 |
| T05 | Rota protegida sem token          | `401`                                    |
| T06 | Dashboard por perfil              | Estruturas diferentes por cargo          |
| T07 | Gerente cria motorista            | `201`, sem hash de senha                 |
| T08 | Motorista cria usuário            | `403`                                    |
| T09 | Gerente cria entrega              | `201`, `status=PENDING`                  |
| T10 | Listagem dinâmica                 | Motorista vê apenas as próprias entregas |
| T11 | Motorista abre entrega alheia     | `404`                                    |
| T12 | Motorista cria entrega            | `403`                                    |
| T13 | Motorista pula etapa              | `409`                                    |
| T14 | Motorista segue fluxo correto     | `IN_TRANSIT`, depois `DELIVERED`         |
| T15 | Editar entrega finalizada         | `409`                                    |
| T16 | Enviar `tenantId` indevido        | `400`                                    |
| T17 | Beta abre entrega da ACME         | `404`                                    |

## 10. Limpeza do ambiente de teste

Para apenas parar os containers e preservar o banco:

```powershell
docker compose down
```

Para apagar também o volume e todos os dados deste projeto:

```powershell
docker compose down -v
```

O segundo comando é destrutivo. Use-o somente quando quiser recomeçar do zero; na próxima execução,
rode novamente as migrations e o seed.

## 11. Problemas comuns

### `401` logo após alterar o JWT secret

Tokens emitidos com o segredo anterior deixam de ser válidos. Reinicie a API e faça login novamente.

### `401` depois de alterar o cargo ou desativar o usuário

É o comportamento esperado. A API revalida o estado atual do usuário em todos os requests.

### `403` quando esperava `200`

Confirme qual token está no header. É comum continuar usando o token do motorista depois de um teste
no Swagger.

### `404` para um UUID que existe

Verifique o tenant e, para motoristas, o responsável pela entrega. A API usa `404` para recursos fora
do escopo autorizado.

### `409` ao repetir a criação

O e-mail é único dentro do tenant e o código de rastreio também. Abra um novo PowerShell para gerar
outro `$stamp` ou altere os valores manualmente.

### Falha de autenticação do PostgreSQL

Confira se `DATABASE_URL` aponta para a mesma porta exposta em `POSTGRES_PORT`. Se já existia outro
PostgreSQL em `5432`, escolha uma porta livre e recrie o container.

### O Compose iniciou, mas os usuários do seed não existem

Migrations e seed são ações diferentes. Execute:

```powershell
npm run seed
```

O seed pode ser repetido sem duplicar os dados básicos.
