/*
  Warnings:

  - The primary key for the `company_sequences` table will be changed. If it partially fails, the table could be left without primary key constraint.

*/
-- AlterTable
ALTER TABLE `companies` ADD COLUMN `max_trade_ins_per_sale` INTEGER NOT NULL DEFAULT 5,
    MODIFY `tax_regime` ENUM('GENERAL', 'SMALL_TAXPAYER') NOT NULL DEFAULT 'SMALL_TAXPAYER';

-- AlterTable
ALTER TABLE `company_sequences` DROP PRIMARY KEY,
    MODIFY `type` ENUM('SALE', 'PURCHASE', 'TRANSFER') NOT NULL,
    ADD PRIMARY KEY (`company_id`, `type`);

-- AlterTable
ALTER TABLE `inventory_units` MODIFY `status` ENUM('PENDING_LABEL', 'IN_STOCK', 'SOLD', 'IN_TRANSIT', 'WRITTEN_OFF') NOT NULL DEFAULT 'IN_STOCK';

-- AlterTable
ALTER TABLE `sales` MODIFY `tax_regime` ENUM('GENERAL', 'SMALL_TAXPAYER') NOT NULL DEFAULT 'SMALL_TAXPAYER';

-- CreateTable
CREATE TABLE `inventory_transfers` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `company_id` INTEGER NOT NULL,
    `folio` VARCHAR(20) NOT NULL,
    `from_branch_id` INTEGER NOT NULL,
    `to_branch_id` INTEGER NOT NULL,
    `status` ENUM('DRAFT', 'IN_TRANSIT', 'RECEIVED', 'CANCELLED') NOT NULL DEFAULT 'DRAFT',
    `created_by_id` INTEGER NOT NULL,
    `shipped_by_id` INTEGER NULL,
    `received_by_id` INTEGER NULL,
    `shipped_at` DATETIME(3) NULL,
    `received_at` DATETIME(3) NULL,
    `cancelled_at` DATETIME(3) NULL,
    `notes` VARCHAR(255) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `inventory_transfers_company_id_from_branch_id_status_idx`(`company_id`, `from_branch_id`, `status`),
    INDEX `inventory_transfers_company_id_to_branch_id_status_idx`(`company_id`, `to_branch_id`, `status`),
    INDEX `inventory_transfers_company_id_created_at_idx`(`company_id`, `created_at`),
    INDEX `inventory_transfers_created_by_id_idx`(`created_by_id`),
    INDEX `inventory_transfers_shipped_by_id_idx`(`shipped_by_id`),
    INDEX `inventory_transfers_received_by_id_idx`(`received_by_id`),
    UNIQUE INDEX `inventory_transfers_company_id_id_key`(`company_id`, `id`),
    UNIQUE INDEX `inventory_transfers_company_id_folio_key`(`company_id`, `folio`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `inventory_transfer_items` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `company_id` INTEGER NOT NULL,
    `transfer_id` INTEGER NOT NULL,
    `product_id` INTEGER NOT NULL,
    `quantity_sent` DECIMAL(12, 3) NOT NULL,
    `quantity_received` DECIMAL(12, 3) NOT NULL DEFAULT 0,

    INDEX `inventory_transfer_items_company_id_transfer_id_idx`(`company_id`, `transfer_id`),
    INDEX `inventory_transfer_items_company_id_product_id_idx`(`company_id`, `product_id`),
    UNIQUE INDEX `inventory_transfer_items_company_id_id_key`(`company_id`, `id`),
    UNIQUE INDEX `inventory_transfer_items_transfer_id_product_id_key`(`transfer_id`, `product_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `inventory_transfer_units` (
    `company_id` INTEGER NOT NULL,
    `transfer_item_id` INTEGER NOT NULL,
    `unit_id` INTEGER NOT NULL,
    `received_at` DATETIME(3) NULL,
    `received_by_id` INTEGER NULL,

    INDEX `inventory_transfer_units_company_id_transfer_item_id_idx`(`company_id`, `transfer_item_id`),
    INDEX `inventory_transfer_units_company_id_unit_id_idx`(`company_id`, `unit_id`),
    INDEX `inventory_transfer_units_received_by_id_idx`(`received_by_id`),
    PRIMARY KEY (`transfer_item_id`, `unit_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `inventory_transfers` ADD CONSTRAINT `inventory_transfers_company_id_fkey` FOREIGN KEY (`company_id`) REFERENCES `companies`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `inventory_transfers` ADD CONSTRAINT `inventory_transfers_company_id_from_branch_id_fkey` FOREIGN KEY (`company_id`, `from_branch_id`) REFERENCES `branches`(`company_id`, `id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `inventory_transfers` ADD CONSTRAINT `inventory_transfers_company_id_to_branch_id_fkey` FOREIGN KEY (`company_id`, `to_branch_id`) REFERENCES `branches`(`company_id`, `id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `inventory_transfers` ADD CONSTRAINT `inventory_transfers_created_by_id_fkey` FOREIGN KEY (`created_by_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `inventory_transfers` ADD CONSTRAINT `inventory_transfers_shipped_by_id_fkey` FOREIGN KEY (`shipped_by_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `inventory_transfers` ADD CONSTRAINT `inventory_transfers_received_by_id_fkey` FOREIGN KEY (`received_by_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `inventory_transfer_items` ADD CONSTRAINT `inventory_transfer_items_company_id_transfer_id_fkey` FOREIGN KEY (`company_id`, `transfer_id`) REFERENCES `inventory_transfers`(`company_id`, `id`) ON DELETE CASCADE ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `inventory_transfer_items` ADD CONSTRAINT `inventory_transfer_items_company_id_product_id_fkey` FOREIGN KEY (`company_id`, `product_id`) REFERENCES `products`(`company_id`, `id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `inventory_transfer_units` ADD CONSTRAINT `inventory_transfer_units_company_id_transfer_item_id_fkey` FOREIGN KEY (`company_id`, `transfer_item_id`) REFERENCES `inventory_transfer_items`(`company_id`, `id`) ON DELETE CASCADE ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `inventory_transfer_units` ADD CONSTRAINT `inventory_transfer_units_company_id_unit_id_fkey` FOREIGN KEY (`company_id`, `unit_id`) REFERENCES `inventory_units`(`company_id`, `id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `inventory_transfer_units` ADD CONSTRAINT `inventory_transfer_units_received_by_id_fkey` FOREIGN KEY (`received_by_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;
