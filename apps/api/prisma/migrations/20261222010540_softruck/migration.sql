-- CreateTable
CREATE TABLE `SoftruckEmpresa` (
    `id` VARCHAR(191) NOT NULL,
    `nome` VARCHAR(191) NOT NULL,
    `fantasia` VARCHAR(191) NULL,
    `cnpj` VARCHAR(191) NULL,
    `email` VARCHAR(191) NULL,
    `principal` BOOLEAN NOT NULL DEFAULT false,
    `inativaEm` DATETIME(3) NULL,
    `clienteId` VARCHAR(191) NULL,
    `vistoEm` DATETIME(3) NOT NULL,
    `removidoEm` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `SoftruckEmpresa_clienteId_key`(`clienteId`),
    INDEX `SoftruckEmpresa_cnpj_idx`(`cnpj`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `SoftruckUsuario` (
    `id` VARCHAR(191) NOT NULL,
    `nome` VARCHAR(191) NOT NULL,
    `username` VARCHAR(191) NULL,
    `email` VARCHAR(191) NULL,
    `cpf` VARCHAR(191) NULL,
    `telefone` VARCHAR(191) NULL,
    `empresaId` VARCHAR(191) NULL,
    `inativoEm` DATETIME(3) NULL,
    `clienteId` VARCHAR(191) NULL,
    `vistoEm` DATETIME(3) NOT NULL,
    `removidoEm` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `SoftruckUsuario_clienteId_key`(`clienteId`),
    INDEX `SoftruckUsuario_cpf_idx`(`cpf`),
    INDEX `SoftruckUsuario_empresaId_idx`(`empresaId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `SoftruckVeiculo` (
    `id` VARCHAR(191) NOT NULL,
    `placa` VARCHAR(191) NULL,
    `marca` VARCHAR(191) NULL,
    `modelo` VARCHAR(191) NULL,
    `ano` VARCHAR(191) NULL,
    `cor` VARCHAR(191) NULL,
    `tipo` VARCHAR(191) NULL,
    `empresaId` VARCHAR(191) NULL,
    `inativoEm` DATETIME(3) NULL,
    `vistoEm` DATETIME(3) NOT NULL,
    `removidoEm` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `SoftruckVeiculo_empresaId_idx`(`empresaId`),
    INDEX `SoftruckVeiculo_placa_idx`(`placa`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `SoftruckDispositivo` (
    `id` VARCHAR(191) NOT NULL,
    `nome` VARCHAR(191) NULL,
    `imei` VARCHAR(191) NULL,
    `modeloId` VARCHAR(191) NULL,
    `chipId` VARCHAR(191) NULL,
    `empresaId` VARCHAR(191) NULL,
    `veiculoId` VARCHAR(191) NULL,
    `vistoEm` DATETIME(3) NOT NULL,
    `removidoEm` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `SoftruckDispositivo_imei_idx`(`imei`),
    INDEX `SoftruckDispositivo_veiculoId_idx`(`veiculoId`),
    INDEX `SoftruckDispositivo_chipId_idx`(`chipId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `SoftruckChip` (
    `id` VARCHAR(191) NOT NULL,
    `serial` VARCHAR(191) NULL,
    `numero` VARCHAR(191) NULL,
    `operadora` VARCHAR(191) NULL,
    `provedor` VARCHAR(191) NULL,
    `apn` VARCHAR(191) NULL,
    `empresaId` VARCHAR(191) NULL,
    `arquivadoEm` DATETIME(3) NULL,
    `vistoEm` DATETIME(3) NOT NULL,
    `removidoEm` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `SoftruckChip_serial_idx`(`serial`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `SoftruckEmpresa` ADD CONSTRAINT `SoftruckEmpresa_clienteId_fkey` FOREIGN KEY (`clienteId`) REFERENCES `Cliente`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `SoftruckUsuario` ADD CONSTRAINT `SoftruckUsuario_clienteId_fkey` FOREIGN KEY (`clienteId`) REFERENCES `Cliente`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
