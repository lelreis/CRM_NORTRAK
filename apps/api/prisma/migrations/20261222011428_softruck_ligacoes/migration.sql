-- AlterTable
ALTER TABLE `softruckdispositivo` ADD COLUMN `principal` BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE `SoftruckVeiculoUsuario` (
    `veiculoId` VARCHAR(191) NOT NULL,
    `usuarioId` VARCHAR(191) NOT NULL,

    INDEX `SoftruckVeiculoUsuario_usuarioId_idx`(`usuarioId`),
    PRIMARY KEY (`veiculoId`, `usuarioId`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
