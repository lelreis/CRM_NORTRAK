-- CreateTable
CREATE TABLE `Produto` (
    `id` VARCHAR(191) NOT NULL,
    `nome` VARCHAR(191) NOT NULL,
    `slug` VARCHAR(191) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `Produto_slug_key`(`slug`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `Plano` (
    `id` VARCHAR(191) NOT NULL,
    `nome` VARCHAR(191) NOT NULL,
    `descricao` TEXT NULL,
    `valor` DECIMAL(10, 2) NOT NULL,
    `periodicidade` ENUM('MENSAL', 'TRIMESTRAL', 'SEMESTRAL', 'ANUAL') NOT NULL DEFAULT 'MENSAL',
    `ativo` BOOLEAN NOT NULL DEFAULT true,
    `produtoId` VARCHAR(191) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `Cliente` (
    `id` VARCHAR(191) NOT NULL,
    `nome` VARCHAR(191) NOT NULL,
    `email` VARCHAR(191) NOT NULL,
    `cpfCnpj` VARCHAR(191) NULL,
    `telefone` VARCHAR(191) NULL,
    `celular` VARCHAR(191) NULL,
    `cep` VARCHAR(191) NULL,
    `endereco` VARCHAR(191) NULL,
    `numero` VARCHAR(191) NULL,
    `complemento` VARCHAR(191) NULL,
    `bairro` VARCHAR(191) NULL,
    `cidade` VARCHAR(191) NULL,
    `uf` VARCHAR(191) NULL,
    `observacoes` TEXT NULL,
    `grupoAsaas` VARCHAR(191) NULL,
    `origem` VARCHAR(191) NULL,
    `vendedor` VARCHAR(191) NULL,
    `status` ENUM('AGUARDANDO_PAGAMENTO', 'ATIVO', 'INADIMPLENTE', 'CANCELADO') NOT NULL DEFAULT 'AGUARDANDO_PAGAMENTO',
    `planoId` VARCHAR(191) NULL,
    `asaasCustomerId` VARCHAR(191) NULL,
    `ativadoEm` DATETIME(3) NULL,
    `canceladoEm` DATETIME(3) NULL,
    `motivoCancelamento` VARCHAR(191) NULL,
    `detalheCancelamento` TEXT NULL,
    `canceladoPor` VARCHAR(191) NULL,
    `removidoEm` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `Cliente_cpfCnpj_key`(`cpfCnpj`),
    UNIQUE INDEX `Cliente_asaasCustomerId_key`(`asaasCustomerId`),
    INDEX `Cliente_status_idx`(`status`),
    INDEX `Cliente_removidoEm_idx`(`removidoEm`),
    INDEX `Cliente_createdAt_idx`(`createdAt`),
    INDEX `Cliente_origem_idx`(`origem`),
    INDEX `Cliente_vendedor_idx`(`vendedor`),
    INDEX `Cliente_motivoCancelamento_idx`(`motivoCancelamento`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `Cobranca` (
    `id` VARCHAR(191) NOT NULL,
    `clienteId` VARCHAR(191) NOT NULL,
    `asaasPaymentId` VARCHAR(191) NULL,
    `valor` DECIMAL(10, 2) NOT NULL,
    `metodo` ENUM('PIX', 'CARTAO_CREDITO', 'BOLETO', 'INDEFINIDO') NOT NULL,
    `status` ENUM('PENDENTE', 'PAGA', 'VENCIDA', 'ESTORNADA', 'CANCELADA') NOT NULL DEFAULT 'PENDENTE',
    `vencimento` DATETIME(3) NOT NULL,
    `pagaEm` DATETIME(3) NULL,
    `descricao` TEXT NULL,
    `linkFatura` TEXT NULL,
    `asaasAssinaturaId` VARCHAR(191) NULL,
    `asaasParcelamentoId` VARCHAR(191) NULL,
    `parcela` INTEGER NULL,
    `faturaVistaEm` DATETIME(3) NULL,
    `boletoVistoEm` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `Cobranca_asaasPaymentId_key`(`asaasPaymentId`),
    INDEX `Cobranca_status_vencimento_idx`(`status`, `vencimento`),
    INDEX `Cobranca_vencimento_idx`(`vencimento`),
    INDEX `Cobranca_asaasAssinaturaId_idx`(`asaasAssinaturaId`),
    INDEX `Cobranca_asaasParcelamentoId_idx`(`asaasParcelamentoId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `Usuario` (
    `id` VARCHAR(191) NOT NULL,
    `nome` VARCHAR(191) NOT NULL,
    `email` VARCHAR(191) NOT NULL,
    `perfil` ENUM('ADMIN', 'OPERADOR') NOT NULL DEFAULT 'OPERADOR',
    `ativo` BOOLEAN NOT NULL DEFAULT true,
    `senhaHash` VARCHAR(191) NULL,
    `trocarSenha` BOOLEAN NOT NULL DEFAULT true,
    `tentativasFalhas` INTEGER NOT NULL DEFAULT 0,
    `bloqueadoAte` DATETIME(3) NULL,
    `ultimoLoginEm` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `Usuario_email_key`(`email`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `Sessao` (
    `id` VARCHAR(191) NOT NULL,
    `tokenHash` VARCHAR(191) NOT NULL,
    `usuarioId` VARCHAR(191) NOT NULL,
    `ip` VARCHAR(191) NULL,
    `userAgent` TEXT NULL,
    `expiraEm` DATETIME(3) NOT NULL,
    `ultimoUsoEm` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `Sessao_tokenHash_key`(`tokenHash`),
    INDEX `Sessao_usuarioId_idx`(`usuarioId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `WebhookEvento` (
    `id` VARCHAR(191) NOT NULL,
    `provedor` VARCHAR(191) NOT NULL,
    `evento` VARCHAR(191) NOT NULL,
    `externoId` VARCHAR(191) NULL,
    `payload` JSON NOT NULL,
    `processadoEm` DATETIME(3) NULL,
    `erro` TEXT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `WebhookEvento_provedor_evento_idx`(`provedor`, `evento`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `Auditoria` (
    `id` VARCHAR(191) NOT NULL,
    `usuarioId` VARCHAR(191) NULL,
    `usuario` VARCHAR(191) NULL,
    `acao` VARCHAR(191) NOT NULL,
    `entidade` VARCHAR(191) NOT NULL,
    `entidadeId` VARCHAR(191) NULL,
    `detalhes` JSON NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `Auditoria_entidade_entidadeId_idx`(`entidade`, `entidadeId`),
    INDEX `Auditoria_createdAt_idx`(`createdAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `SincronizacaoAsaas` (
    `id` VARCHAR(191) NOT NULL,
    `iniciadaEm` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `concluidaEm` DATETIME(3) NULL,
    `situacao` VARCHAR(191) NOT NULL,
    `usuario` VARCHAR(191) NULL,
    `resumo` JSON NULL,
    `erro` TEXT NULL,

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `Assinatura` (
    `id` VARCHAR(191) NOT NULL,
    `asaasSubscriptionId` VARCHAR(191) NOT NULL,
    `clienteId` VARCHAR(191) NOT NULL,
    `planoId` VARCHAR(191) NULL,
    `descricao` TEXT NULL,
    `chaveDescricao` VARCHAR(191) NOT NULL,
    `valor` DECIMAL(10, 2) NOT NULL,
    `ciclo` VARCHAR(191) NOT NULL,
    `metodo` ENUM('PIX', 'CARTAO_CREDITO', 'BOLETO', 'INDEFINIDO') NOT NULL,
    `situacao` VARCHAR(191) NOT NULL,
    `proximoVencimento` DATETIME(3) NULL,
    `fimEm` DATETIME(3) NULL,
    `removida` BOOLEAN NOT NULL DEFAULT false,
    `criadaEm` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `Assinatura_asaasSubscriptionId_key`(`asaasSubscriptionId`),
    INDEX `Assinatura_clienteId_idx`(`clienteId`),
    INDEX `Assinatura_chaveDescricao_idx`(`chaveDescricao`),
    INDEX `Assinatura_situacao_idx`(`situacao`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `MapeamentoPlano` (
    `id` VARCHAR(191) NOT NULL,
    `chaveDescricao` VARCHAR(191) NOT NULL,
    `planoId` VARCHAR(191) NOT NULL,
    `usuario` VARCHAR(191) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `MapeamentoPlano_chaveDescricao_key`(`chaveDescricao`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `ConfiguracaoCobranca` (
    `id` VARCHAR(191) NOT NULL DEFAULT 'padrao',
    `usarPadraoAsaas` BOOLEAN NOT NULL DEFAULT true,
    `multaPercentual` DECIMAL(5, 2) NOT NULL DEFAULT 2,
    `jurosMensal` DECIMAL(5, 2) NOT NULL DEFAULT 1,
    `descontoPercentual` DECIMAL(5, 2) NOT NULL DEFAULT 0,
    `descontoDias` INTEGER NOT NULL DEFAULT 0,
    `grupoClientePadrao` VARCHAR(191) NULL,
    `usuario` VARCHAR(191) NULL,
    `updatedAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `ConfiguracaoNotificacoes` (
    `id` VARCHAR(191) NOT NULL DEFAULT 'padrao',
    `regras` JSON NOT NULL,
    `aplicarNovos` BOOLEAN NOT NULL DEFAULT true,
    `modelo` VARCHAR(191) NULL,
    `usuario` VARCHAR(191) NULL,
    `updatedAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `LancamentoAsaas` (
    `id` VARCHAR(191) NOT NULL,
    `asaasId` VARCHAR(191) NOT NULL,
    `data` DATETIME(3) NOT NULL,
    `tipo` VARCHAR(191) NOT NULL,
    `valor` DECIMAL(12, 2) NOT NULL,
    `descricao` TEXT NULL,
    `asaasPaymentId` VARCHAR(191) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `LancamentoAsaas_asaasId_key`(`asaasId`),
    INDEX `LancamentoAsaas_data_idx`(`data`),
    INDEX `LancamentoAsaas_tipo_data_idx`(`tipo`, `data`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `Despesa` (
    `id` VARCHAR(191) NOT NULL,
    `descricao` VARCHAR(191) NOT NULL,
    `categoria` VARCHAR(191) NOT NULL,
    `valor` DECIMAL(12, 2) NOT NULL,
    `data` DATETIME(3) NOT NULL,
    `observacao` TEXT NULL,
    `recorrencia` VARCHAR(191) NULL,
    `usuario` VARCHAR(191) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `Despesa_data_idx`(`data`),
    INDEX `Despesa_categoria_idx`(`categoria`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `Plano` ADD CONSTRAINT `Plano_produtoId_fkey` FOREIGN KEY (`produtoId`) REFERENCES `Produto`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Cliente` ADD CONSTRAINT `Cliente_planoId_fkey` FOREIGN KEY (`planoId`) REFERENCES `Plano`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Cobranca` ADD CONSTRAINT `Cobranca_clienteId_fkey` FOREIGN KEY (`clienteId`) REFERENCES `Cliente`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Sessao` ADD CONSTRAINT `Sessao_usuarioId_fkey` FOREIGN KEY (`usuarioId`) REFERENCES `Usuario`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Assinatura` ADD CONSTRAINT `Assinatura_clienteId_fkey` FOREIGN KEY (`clienteId`) REFERENCES `Cliente`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Assinatura` ADD CONSTRAINT `Assinatura_planoId_fkey` FOREIGN KEY (`planoId`) REFERENCES `Plano`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `MapeamentoPlano` ADD CONSTRAINT `MapeamentoPlano_planoId_fkey` FOREIGN KEY (`planoId`) REFERENCES `Plano`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
