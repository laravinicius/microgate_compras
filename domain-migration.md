# Migracao do Compras para microgateit.com.br

Endereco principal: https://compras.microgateit.com.br
Remetente: service@microgateit.com.br, usando smtp.hostinger.com:465 (TLS).
Portal e Restrito continuam no dominio anterior. Manter o Compras antigo acessivel por pelo menos 90 dias da ativacao; para 19/10/2026, revisar a coexistencia em 17/01/2027. Nao ha expiracao automatica.

## Configuracao e ativacao

1. Confirmar HTTPS e `/api/health` nos dois dominios. No proxy publico, encaminhar o novo Compras ao mesmo servidor/porta 8081, com certificado valido.
2. No bloco do Compras em `/etc/nginx/sites-available/microgateinformatica`, aceitar `compras.microgateit.com.br compras.microgateinformatica.com.br`. Validar com `sudo nginx -t` e aplicar com `sudo systemctl reload nginx`.
3. Em `backend/.env`, configurar `FRONTEND_URL` com o novo Compras e `FRONTEND_URLS` com ele em primeiro lugar, seguido das origens anteriores. Atualizar as listas em `backend/ecosystem.config.cjs` para HML/PRD. O PM2 tem prioridade sobre o `.env`; os links de email usam a primeira origem da lista efetiva.
4. Confirmar as caixas novas dos usuarios, os aliases/encaminhamentos antigos e a autenticacao SMTP do novo remetente. Configurar `SMTP_USER` e `SMTP_FROM` com `service@microgateit.com.br`, usando a credencial validada em `SMTP_PASS`. Manter `ENABLE_EMAIL=true`.
5. Guardar copias privadas do `.env`, configuracao PM2, dump PM2, Nginx e pagina do portal. Os backups contem segredos e devem ficar fora do repositorio, em diretorio de modo 700 e arquivos de modo 600.
6. Simular e testar a migracao com os comandos abaixo. Em janela curta, pausar novos pedidos com `pm2 stop compras-backend`, aplicar a migracao e reaplicar o PM2. Em caso de falha, restaurar a configuracao anterior e iniciar novamente o backend; nao deixar o processo parado.
7. Atualizar somente o link Acessar Compras em `/var/www/html/index.html`, preservando os demais sistemas.

```bash
cd /var/www/microgate_compras
npm test
node backend/scripts/migrate_email_domain.js
# O diretorio de backup deve existir com modo 700. O arquivo deve ser novo.
node backend/scripts/migrate_email_domain.js --apply --backup /caminho/privado/emails.json
pm2 startOrReload backend/ecosystem.config.cjs --only compras-backend --env prd --update-env
pm2 save
```

Para deploys posteriores, `npm run reload:prd` faz build, reaplica o ambiente PRD e salva o PM2. Use `reload:hml` somente no servidor HML. O comando sem ambiente nao assume um destino.

O script de dados altera somente `users.email` no dominio exato antigo, preserva o nome antes do @, verifica duplicidades sem diferenciar maiusculas, bloqueia alteracoes concorrentes durante a transacao e grava o mapeamento antes do commit. Sem `--apply`, realiza apenas leitura. A migracao e idempotente. Nao execute os scripts de inicializacao do banco para esta troca.

## Verificacao

- `/` e `/api/health` devem retornar 200 nos dois dominios, com certificado valido.
- OPTIONS para `/api/health` com Origin dos dois Compras, Portal, Restrito e IPs permitidos deve retornar a origem correspondente. Uma origem externa deve continuar bloqueada.
- Conferir os sete emails migrados e a preservacao dos demais cadastros, nomes de acesso, perfis, pedidos e historicos.
- Testar login, permissoes dos tres perfis, pedidos e midias. O armazenamento de login e separado por origem; novo dominio pede novo login.
- Testar os dois modelos de notificacao com destinatario controlado. O script abaixo envia mensagens reais, mas nao cria nem altera pedidos:

```bash
cd /var/www/microgate_compras/backend
node scripts/send_test_email.js service@microgateit.com.br created 900000001
node scripts/send_test_email.js service@microgateit.com.br approved 900000002
```

Os IDs acima sao sinteticos: servem para validar a formacao do link, sem abrir um pedido real. Para validar a abertura de um pedido e o login, usar um ID existente ao qual o usuario de teste tenha acesso. O script exige destinatario explicito; nao existe destinatario fixo.

Confirmar recebimento e verificar os cabecalhos SPF/DKIM/DMARC. Recebimento dentro da Hostinger nao comprova a entregabilidade a provedores externos. Autenticacao SMTP ou `/api/health` isoladamente tambem nao comprovam entrega. Em 19/10 os registros publicados eram MX mx1/mx2.hostinger.com, SPF `_spf.mail.hostinger.com`, tres CNAME hostingermail-a/b/c e DMARC `p=none`.

Falha na notificacao de criacao pode mudar o pedido para `email_pending`; falha na aprovacao aparece nos logs. Nao existe reenvio automatico. Nao desative emails durante a migracao como mecanismo de pausa: o retorno falso tambem pode marcar pedidos como pendentes.

## Reversao

1. Pausar novos pedidos e preservar as alteracoes de negocio ocorridas apos a migracao.
2. Conferir e aplicar o mapeamento inverso:

```bash
cd /var/www/microgate_compras
node backend/scripts/migrate_email_domain.js --rollback /caminho/privado/emails.json
node backend/scripts/migrate_email_domain.js --rollback /caminho/privado/emails.json --apply
```

3. Restaurar as copias anteriores do `.env`, PM2, Nginx e link do portal. Reaplicar o PM2 com `--env prd --update-env`, salvar e validar Nginx antes de recarrega-lo.
4. Verificar saude, CORS e envio com o dominio anterior. A reversao altera apenas os emails mapeados por ID e aborta se algum deles foi alterado depois, evitando sobrescrever manutencao posterior. Pedidos e historicos nao sao revertidos.

## Registro operacional

Os backups desta ativacao ficam em `/home/administrador/.local/state/microgate-compras/domain-migration-20261019T123501Z`. O arquivo `manifest.json` relaciona as configuracoes originais, e `emails.json` registra a alteracao dos destinatarios. Consulte `status.json` nesse diretorio para o resultado das verificacoes e pendencias de ativacao.

Ativacao de 19/10/2026: sete emails migrados, campos restantes dos oito usuarios conferidos e preservados, PM2 PRD reaplicado e salvo, CORS verificado nas seis origens e link do portal atualizado. Os dois modelos foram recebidos em service@microgateit.com.br com SPF/DKIM/DMARC aprovados. Login e leitura de pedidos dos tres perfis foram testados em instancia isolada usando tabelas temporarias, sem alterar pedidos de producao; imagem existente passou e nao havia video para amostragem. Build do frontend e testes automatizados passaram.

Pendencia local: o arquivo Nginx aceita os dois hostnames e passou na validacao de sintaxe com os includes dos sites, mas a recarga do servico exige autenticacao administrativa indisponivel nesta sessao. Executar `sudo nginx -t` e `sudo systemctl reload nginx`. Ambos os dominios ja respondem por HTTPS e a API opera; essa pendencia nao impediu o acesso atual pelo proxy. Os certificados atuais expiram em 17/01/2027; confirmar a renovacao automatica no proxy publico e a continuidade das caixas/aliases antigos na Hostinger. O teste de correio foi entre caixas Hostinger; entrega a outros provedores e navegacao interativa por usuario continuam como verificacoes operacionais.
