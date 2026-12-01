-- CreateTable
CREATE TABLE `departments` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `code` VARCHAR(4) NOT NULL,
    `name` VARCHAR(80) NOT NULL,

    UNIQUE INDEX `departments_code_key`(`code`),
    UNIQUE INDEX `departments_name_key`(`name`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `municipalities` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `department_id` INTEGER NOT NULL,
    `code` VARCHAR(6) NOT NULL,
    `name` VARCHAR(100) NOT NULL,

    UNIQUE INDEX `municipalities_code_key`(`code`),
    INDEX `municipalities_department_id_idx`(`department_id`),
    UNIQUE INDEX `municipalities_department_id_name_key`(`department_id`, `name`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `companies` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `name` VARCHAR(150) NOT NULL,
    `slug` VARCHAR(100) NOT NULL,
    `legal_name` VARCHAR(200) NULL,
    `nit` VARCHAR(20) NULL,
    `email` VARCHAR(150) NULL,
    `phone` VARCHAR(30) NULL,
    `municipality_id` INTEGER NULL,
    `zone` VARCHAR(20) NULL,
    `address` VARCHAR(255) NULL,
    `logo_url` VARCHAR(500) NULL,
    `currency` VARCHAR(3) NOT NULL DEFAULT 'GTQ',
    `tax_regime` ENUM('GENERAL', 'SMALL_TAXPAYER') NOT NULL DEFAULT 'GENERAL',
    `default_tax_rate` DECIMAL(5, 4) NOT NULL DEFAULT 0.1200,
    `prices_include_tax` BOOLEAN NOT NULL DEFAULT true,
    `timezone` VARCHAR(50) NOT NULL DEFAULT 'America/Guatemala',
    `status` ENUM('ACTIVE', 'SUSPENDED') NOT NULL DEFAULT 'ACTIVE',
    `created_by_id` INTEGER NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,
    `deleted_at` DATETIME(3) NULL,

    UNIQUE INDEX `companies_slug_key`(`slug`),
    INDEX `companies_municipality_id_idx`(`municipality_id`),
    INDEX `companies_status_idx`(`status`),
    INDEX `companies_created_by_id_idx`(`created_by_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `company_sequences` (
    `company_id` INTEGER NOT NULL,
    `type` ENUM('SALE', 'PURCHASE') NOT NULL,
    `prefix` VARCHAR(10) NOT NULL,
    `next_value` INTEGER NOT NULL DEFAULT 1,
    `updated_at` DATETIME(3) NOT NULL,

    PRIMARY KEY (`company_id`, `type`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `platform_audit_logs` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `user_id` INTEGER NOT NULL,
    `action` ENUM('COMPANY_CREATED', 'COMPANY_UPDATED', 'COMPANY_SUSPENDED', 'COMPANY_REACTIVATED', 'OWNER_INVITED', 'SUPPORT_SESSION_STARTED') NOT NULL,
    `company_id` INTEGER NULL,
    `metadata` JSON NULL,
    `ip_address` VARCHAR(45) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `platform_audit_logs_user_id_created_at_idx`(`user_id`, `created_at`),
    INDEX `platform_audit_logs_company_id_created_at_idx`(`company_id`, `created_at`),
    INDEX `platform_audit_logs_action_created_at_idx`(`action`, `created_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `branches` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `company_id` INTEGER NOT NULL,
    `code` VARCHAR(20) NOT NULL,
    `name` VARCHAR(100) NOT NULL,
    `municipality_id` INTEGER NULL,
    `zone` VARCHAR(20) NULL,
    `address` VARCHAR(255) NULL,
    `phone` VARCHAR(30) NULL,
    `is_active` BOOLEAN NOT NULL DEFAULT true,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,
    `deleted_at` DATETIME(3) NULL,

    INDEX `branches_company_id_is_active_idx`(`company_id`, `is_active`),
    INDEX `branches_municipality_id_idx`(`municipality_id`),
    UNIQUE INDEX `branches_company_id_id_key`(`company_id`, `id`),
    UNIQUE INDEX `branches_company_id_code_key`(`company_id`, `code`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `users` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `company_id` INTEGER NULL,
    `branch_id` INTEGER NULL,
    `platform_role` ENUM('SUPER_ADMIN') NULL,
    `company_role` ENUM('OWNER', 'EMPLOYEE') NULL,
    `email` VARCHAR(150) NOT NULL,
    `password_hash` VARCHAR(255) NOT NULL,
    `full_name` VARCHAR(150) NOT NULL,
    `status` ENUM('ACTIVE', 'INACTIVE') NOT NULL DEFAULT 'ACTIVE',
    `last_login_at` DATETIME(3) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,
    `deleted_at` DATETIME(3) NULL,

    UNIQUE INDEX `users_email_key`(`email`),
    INDEX `users_company_id_status_idx`(`company_id`, `status`),
    INDEX `users_company_id_branch_id_idx`(`company_id`, `branch_id`),
    UNIQUE INDEX `users_company_id_id_key`(`company_id`, `id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `company_invitations` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `company_id` INTEGER NOT NULL,
    `email` VARCHAR(150) NOT NULL,
    `role` ENUM('OWNER', 'EMPLOYEE') NOT NULL,
    `branch_id` INTEGER NULL,
    `token_hash` CHAR(64) NOT NULL,
    `invited_by_id` INTEGER NOT NULL,
    `expires_at` DATETIME(3) NOT NULL,
    `accepted_at` DATETIME(3) NULL,
    `revoked_at` DATETIME(3) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `company_invitations_token_hash_key`(`token_hash`),
    INDEX `company_invitations_company_id_email_idx`(`company_id`, `email`),
    INDEX `company_invitations_company_id_branch_id_idx`(`company_id`, `branch_id`),
    INDEX `company_invitations_invited_by_id_idx`(`invited_by_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `categories` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `company_id` INTEGER NOT NULL,
    `parent_id` INTEGER NULL,
    `name` VARCHAR(100) NOT NULL,
    `description` VARCHAR(255) NULL,
    `is_active` BOOLEAN NOT NULL DEFAULT true,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,
    `deleted_at` DATETIME(3) NULL,

    INDEX `categories_company_id_is_active_idx`(`company_id`, `is_active`),
    UNIQUE INDEX `categories_company_id_id_key`(`company_id`, `id`),
    UNIQUE INDEX `categories_company_id_parent_id_name_key`(`company_id`, `parent_id`, `name`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `units` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `code` VARCHAR(10) NOT NULL,
    `name` VARCHAR(50) NOT NULL,
    `allows_decimals` BOOLEAN NOT NULL DEFAULT false,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `units_code_key`(`code`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `products` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `company_id` INTEGER NOT NULL,
    `sku` VARCHAR(50) NOT NULL,
    `barcode` VARCHAR(50) NULL,
    `name` VARCHAR(150) NOT NULL,
    `description` TEXT NULL,
    `category_id` INTEGER NOT NULL,
    `unit_id` INTEGER NOT NULL,
    `condition` ENUM('NEW', 'USED') NOT NULL DEFAULT 'NEW',
    `tracking_mode` ENUM('SERIAL', 'QUANTITY') NOT NULL DEFAULT 'QUANTITY',
    `cost_price` DECIMAL(12, 2) NOT NULL DEFAULT 0,
    `sale_price` DECIMAL(12, 2) NOT NULL,
    `tax_rate` DECIMAL(5, 4) NOT NULL DEFAULT 0.1200,
    `trade_in_value` DECIMAL(12, 2) NULL,
    `is_active` BOOLEAN NOT NULL DEFAULT true,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,
    `deleted_at` DATETIME(3) NULL,

    INDEX `products_company_id_is_active_idx`(`company_id`, `is_active`),
    INDEX `products_company_id_category_id_idx`(`company_id`, `category_id`),
    INDEX `products_company_id_name_idx`(`company_id`, `name`),
    INDEX `products_unit_id_idx`(`unit_id`),
    UNIQUE INDEX `products_company_id_id_key`(`company_id`, `id`),
    UNIQUE INDEX `products_company_id_sku_key`(`company_id`, `sku`),
    UNIQUE INDEX `products_company_id_barcode_key`(`company_id`, `barcode`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `stock` (
    `company_id` INTEGER NOT NULL,
    `product_id` INTEGER NOT NULL,
    `branch_id` INTEGER NOT NULL,
    `quantity` DECIMAL(12, 3) NOT NULL DEFAULT 0,
    `min_stock` DECIMAL(12, 3) NOT NULL DEFAULT 0,
    `version` INTEGER NOT NULL DEFAULT 0,
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `stock_company_id_branch_id_idx`(`company_id`, `branch_id`),
    PRIMARY KEY (`product_id`, `branch_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `inventory_units` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `company_id` INTEGER NOT NULL,
    `product_id` INTEGER NOT NULL,
    `branch_id` INTEGER NOT NULL,
    `code` VARCHAR(32) NOT NULL,
    `status` ENUM('IN_STOCK', 'SOLD', 'IN_TRANSIT', 'WRITTEN_OFF') NOT NULL DEFAULT 'IN_STOCK',
    `origin` ENUM('INITIAL_LOAD', 'PURCHASE', 'TRADE_IN', 'ADJUSTMENT') NOT NULL,
    `purchase_item_id` INTEGER NULL,
    `manufacturer_serial` VARCHAR(80) NULL,
    `unit_cost` DECIMAL(12, 2) NOT NULL DEFAULT 0,
    `received_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `sold_at` DATETIME(3) NULL,
    `created_by_id` INTEGER NOT NULL,
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `inventory_units_code_key`(`code`),
    INDEX `inventory_units_company_id_branch_id_status_idx`(`company_id`, `branch_id`, `status`),
    INDEX `inventory_units_company_id_product_id_status_idx`(`company_id`, `product_id`, `status`),
    INDEX `inventory_units_purchase_item_id_idx`(`purchase_item_id`),
    INDEX `inventory_units_created_by_id_idx`(`created_by_id`),
    UNIQUE INDEX `inventory_units_company_id_id_key`(`company_id`, `id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `inventory_movements` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `company_id` INTEGER NOT NULL,
    `product_id` INTEGER NOT NULL,
    `branch_id` INTEGER NOT NULL,
    `unit_id` INTEGER NULL,
    `user_id` INTEGER NOT NULL,
    `type` ENUM('PURCHASE_IN', 'SALE_OUT', 'SALE_CANCEL_IN', 'RETURN_IN', 'TRADE_IN_IN', 'TRADE_IN_CANCEL_OUT', 'ADJUSTMENT_IN', 'ADJUSTMENT_OUT', 'TRANSFER_IN', 'TRANSFER_OUT') NOT NULL,
    `quantity` DECIMAL(12, 3) NOT NULL,
    `stock_before` DECIMAL(12, 3) NOT NULL,
    `stock_after` DECIMAL(12, 3) NOT NULL,
    `unit_cost` DECIMAL(12, 2) NULL,
    `reference_type` ENUM('SALE', 'SALE_TRADE_IN', 'PURCHASE', 'ADJUSTMENT', 'TRANSFER', 'INVENTORY_COUNT') NULL,
    `reference_id` INTEGER NULL,
    `notes` VARCHAR(255) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `inventory_movements_company_id_created_at_idx`(`company_id`, `created_at`),
    INDEX `inventory_movements_company_id_product_id_created_at_idx`(`company_id`, `product_id`, `created_at`),
    INDEX `inventory_movements_company_id_branch_id_created_at_idx`(`company_id`, `branch_id`, `created_at`),
    INDEX `inventory_movements_company_id_unit_id_idx`(`company_id`, `unit_id`),
    INDEX `inventory_movements_company_id_reference_type_reference_id_idx`(`company_id`, `reference_type`, `reference_id`),
    INDEX `inventory_movements_user_id_idx`(`user_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `inventory_counts` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `company_id` INTEGER NOT NULL,
    `branch_id` INTEGER NOT NULL,
    `status` ENUM('OPEN', 'CLOSED', 'CANCELLED') NOT NULL DEFAULT 'OPEN',
    `started_by_id` INTEGER NOT NULL,
    `closed_by_id` INTEGER NULL,
    `started_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `closed_at` DATETIME(3) NULL,
    `notes` VARCHAR(255) NULL,

    INDEX `inventory_counts_company_id_branch_id_status_idx`(`company_id`, `branch_id`, `status`),
    INDEX `inventory_counts_started_by_id_idx`(`started_by_id`),
    INDEX `inventory_counts_closed_by_id_idx`(`closed_by_id`),
    UNIQUE INDEX `inventory_counts_company_id_id_key`(`company_id`, `id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `inventory_count_scans` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `company_id` INTEGER NOT NULL,
    `count_id` INTEGER NOT NULL,
    `unit_id` INTEGER NOT NULL,
    `scanned_by_id` INTEGER NOT NULL,
    `scanned_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `inventory_count_scans_company_id_unit_id_idx`(`company_id`, `unit_id`),
    INDEX `inventory_count_scans_scanned_by_id_idx`(`scanned_by_id`),
    UNIQUE INDEX `inventory_count_scans_count_id_unit_id_key`(`count_id`, `unit_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `inventory_count_items` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `company_id` INTEGER NOT NULL,
    `count_id` INTEGER NOT NULL,
    `product_id` INTEGER NOT NULL,
    `expected_qty` DECIMAL(12, 3) NOT NULL,
    `counted_qty` DECIMAL(12, 3) NOT NULL,

    INDEX `inventory_count_items_company_id_product_id_idx`(`company_id`, `product_id`),
    UNIQUE INDEX `inventory_count_items_count_id_product_id_key`(`count_id`, `product_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `suppliers` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `company_id` INTEGER NOT NULL,
    `name` VARCHAR(150) NOT NULL,
    `nit` VARCHAR(20) NULL,
    `contact_name` VARCHAR(150) NULL,
    `email` VARCHAR(150) NULL,
    `phone` VARCHAR(30) NULL,
    `address` VARCHAR(255) NULL,
    `is_active` BOOLEAN NOT NULL DEFAULT true,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,
    `deleted_at` DATETIME(3) NULL,

    INDEX `suppliers_company_id_is_active_idx`(`company_id`, `is_active`),
    INDEX `suppliers_company_id_name_idx`(`company_id`, `name`),
    UNIQUE INDEX `suppliers_company_id_id_key`(`company_id`, `id`),
    UNIQUE INDEX `suppliers_company_id_nit_key`(`company_id`, `nit`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `purchases` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `company_id` INTEGER NOT NULL,
    `folio` VARCHAR(20) NOT NULL,
    `supplier_id` INTEGER NOT NULL,
    `branch_id` INTEGER NOT NULL,
    `user_id` INTEGER NOT NULL,
    `status` ENUM('DRAFT', 'RECEIVED', 'CANCELLED') NOT NULL DEFAULT 'DRAFT',
    `invoice_number` VARCHAR(50) NULL,
    `subtotal` DECIMAL(12, 2) NOT NULL DEFAULT 0,
    `tax` DECIMAL(12, 2) NOT NULL DEFAULT 0,
    `total` DECIMAL(12, 2) NOT NULL DEFAULT 0,
    `notes` VARCHAR(255) NULL,
    `received_at` DATETIME(3) NULL,
    `cancelled_at` DATETIME(3) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `purchases_company_id_supplier_id_idx`(`company_id`, `supplier_id`),
    INDEX `purchases_company_id_branch_id_idx`(`company_id`, `branch_id`),
    INDEX `purchases_company_id_status_created_at_idx`(`company_id`, `status`, `created_at`),
    INDEX `purchases_user_id_idx`(`user_id`),
    UNIQUE INDEX `purchases_company_id_id_key`(`company_id`, `id`),
    UNIQUE INDEX `purchases_company_id_folio_key`(`company_id`, `folio`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `purchase_items` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `purchase_id` INTEGER NOT NULL,
    `product_id` INTEGER NOT NULL,
    `quantity` DECIMAL(12, 3) NOT NULL,
    `unit_cost` DECIMAL(12, 2) NOT NULL,
    `tax_rate` DECIMAL(5, 4) NOT NULL,
    `subtotal` DECIMAL(12, 2) NOT NULL,

    INDEX `purchase_items_product_id_idx`(`product_id`),
    UNIQUE INDEX `purchase_items_purchase_id_product_id_key`(`purchase_id`, `product_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `customers` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `company_id` INTEGER NOT NULL,
    `name` VARCHAR(150) NOT NULL,
    `nit` VARCHAR(20) NULL,
    `email` VARCHAR(150) NULL,
    `phone` VARCHAR(30) NULL,
    `address` VARCHAR(255) NULL,
    `is_active` BOOLEAN NOT NULL DEFAULT true,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,
    `deleted_at` DATETIME(3) NULL,

    INDEX `customers_company_id_is_active_idx`(`company_id`, `is_active`),
    INDEX `customers_company_id_name_idx`(`company_id`, `name`),
    UNIQUE INDEX `customers_company_id_id_key`(`company_id`, `id`),
    UNIQUE INDEX `customers_company_id_nit_key`(`company_id`, `nit`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `sales` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `company_id` INTEGER NOT NULL,
    `folio` VARCHAR(20) NOT NULL,
    `customer_id` INTEGER NOT NULL,
    `branch_id` INTEGER NOT NULL,
    `user_id` INTEGER NOT NULL,
    `status` ENUM('COMPLETED', 'CANCELLED') NOT NULL DEFAULT 'COMPLETED',
    `tax_regime` ENUM('GENERAL', 'SMALL_TAXPAYER') NOT NULL DEFAULT 'GENERAL',
    `subtotal` DECIMAL(12, 2) NOT NULL,
    `discount` DECIMAL(12, 2) NOT NULL DEFAULT 0,
    `trade_in_total` DECIMAL(12, 2) NOT NULL DEFAULT 0,
    `tax` DECIMAL(12, 2) NOT NULL,
    `total` DECIMAL(12, 2) NOT NULL,
    `notes` VARCHAR(255) NULL,
    `cancel_reason` VARCHAR(255) NULL,
    `cancelled_at` DATETIME(3) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `sales_company_id_customer_id_idx`(`company_id`, `customer_id`),
    INDEX `sales_company_id_branch_id_created_at_idx`(`company_id`, `branch_id`, `created_at`),
    INDEX `sales_company_id_status_created_at_idx`(`company_id`, `status`, `created_at`),
    INDEX `sales_company_id_created_at_idx`(`company_id`, `created_at`),
    INDEX `sales_user_id_idx`(`user_id`),
    UNIQUE INDEX `sales_company_id_id_key`(`company_id`, `id`),
    UNIQUE INDEX `sales_company_id_folio_key`(`company_id`, `folio`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `sale_items` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `sale_id` INTEGER NOT NULL,
    `product_id` INTEGER NOT NULL,
    `quantity` DECIMAL(12, 3) NOT NULL,
    `unit_price` DECIMAL(12, 2) NOT NULL,
    `unit_cost` DECIMAL(12, 2) NOT NULL,
    `discount` DECIMAL(12, 2) NOT NULL DEFAULT 0,
    `tax_rate` DECIMAL(5, 4) NOT NULL,
    `taxable_amount` DECIMAL(12, 2) NOT NULL,
    `tax_amount` DECIMAL(12, 2) NOT NULL,
    `subtotal` DECIMAL(12, 2) NOT NULL,

    INDEX `sale_items_product_id_idx`(`product_id`),
    UNIQUE INDEX `sale_items_sale_id_product_id_key`(`sale_id`, `product_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `sale_item_units` (
    `company_id` INTEGER NOT NULL,
    `sale_item_id` INTEGER NOT NULL,
    `unit_id` INTEGER NOT NULL,

    INDEX `sale_item_units_company_id_unit_id_idx`(`company_id`, `unit_id`),
    PRIMARY KEY (`sale_item_id`, `unit_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `sale_trade_ins` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `company_id` INTEGER NOT NULL,
    `sale_id` INTEGER NOT NULL,
    `product_id` INTEGER NOT NULL,
    `unit_id` INTEGER NULL,
    `quantity` DECIMAL(12, 3) NOT NULL DEFAULT 1,
    `unit_value` DECIMAL(12, 2) NOT NULL,
    `total_value` DECIMAL(12, 2) NOT NULL,
    `notes` VARCHAR(255) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `sale_trade_ins_company_id_sale_id_idx`(`company_id`, `sale_id`),
    INDEX `sale_trade_ins_company_id_product_id_idx`(`company_id`, `product_id`),
    UNIQUE INDEX `sale_trade_ins_company_id_unit_id_key`(`company_id`, `unit_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `payment_methods` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `code` VARCHAR(20) NOT NULL,
    `name` VARCHAR(50) NOT NULL,
    `is_active` BOOLEAN NOT NULL DEFAULT true,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `payment_methods_code_key`(`code`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `payments` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `sale_id` INTEGER NOT NULL,
    `payment_method_id` INTEGER NOT NULL,
    `amount` DECIMAL(12, 2) NOT NULL,
    `reference` VARCHAR(100) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `payments_sale_id_idx`(`sale_id`),
    INDEX `payments_payment_method_id_idx`(`payment_method_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `municipalities` ADD CONSTRAINT `municipalities_department_id_fkey` FOREIGN KEY (`department_id`) REFERENCES `departments`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `companies` ADD CONSTRAINT `companies_municipality_id_fkey` FOREIGN KEY (`municipality_id`) REFERENCES `municipalities`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `companies` ADD CONSTRAINT `companies_created_by_id_fkey` FOREIGN KEY (`created_by_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `company_sequences` ADD CONSTRAINT `company_sequences_company_id_fkey` FOREIGN KEY (`company_id`) REFERENCES `companies`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `platform_audit_logs` ADD CONSTRAINT `platform_audit_logs_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `platform_audit_logs` ADD CONSTRAINT `platform_audit_logs_company_id_fkey` FOREIGN KEY (`company_id`) REFERENCES `companies`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `branches` ADD CONSTRAINT `branches_company_id_fkey` FOREIGN KEY (`company_id`) REFERENCES `companies`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `branches` ADD CONSTRAINT `branches_municipality_id_fkey` FOREIGN KEY (`municipality_id`) REFERENCES `municipalities`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `users` ADD CONSTRAINT `users_company_id_fkey` FOREIGN KEY (`company_id`) REFERENCES `companies`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `users` ADD CONSTRAINT `users_company_id_branch_id_fkey` FOREIGN KEY (`company_id`, `branch_id`) REFERENCES `branches`(`company_id`, `id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `company_invitations` ADD CONSTRAINT `company_invitations_company_id_fkey` FOREIGN KEY (`company_id`) REFERENCES `companies`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `company_invitations` ADD CONSTRAINT `company_invitations_company_id_branch_id_fkey` FOREIGN KEY (`company_id`, `branch_id`) REFERENCES `branches`(`company_id`, `id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `company_invitations` ADD CONSTRAINT `company_invitations_invited_by_id_fkey` FOREIGN KEY (`invited_by_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `categories` ADD CONSTRAINT `categories_company_id_fkey` FOREIGN KEY (`company_id`) REFERENCES `companies`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `categories` ADD CONSTRAINT `categories_company_id_parent_id_fkey` FOREIGN KEY (`company_id`, `parent_id`) REFERENCES `categories`(`company_id`, `id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `products` ADD CONSTRAINT `products_company_id_fkey` FOREIGN KEY (`company_id`) REFERENCES `companies`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `products` ADD CONSTRAINT `products_company_id_category_id_fkey` FOREIGN KEY (`company_id`, `category_id`) REFERENCES `categories`(`company_id`, `id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `products` ADD CONSTRAINT `products_unit_id_fkey` FOREIGN KEY (`unit_id`) REFERENCES `units`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `stock` ADD CONSTRAINT `stock_company_id_fkey` FOREIGN KEY (`company_id`) REFERENCES `companies`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `stock` ADD CONSTRAINT `stock_company_id_product_id_fkey` FOREIGN KEY (`company_id`, `product_id`) REFERENCES `products`(`company_id`, `id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `stock` ADD CONSTRAINT `stock_company_id_branch_id_fkey` FOREIGN KEY (`company_id`, `branch_id`) REFERENCES `branches`(`company_id`, `id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `inventory_units` ADD CONSTRAINT `inventory_units_company_id_fkey` FOREIGN KEY (`company_id`) REFERENCES `companies`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `inventory_units` ADD CONSTRAINT `inventory_units_company_id_product_id_fkey` FOREIGN KEY (`company_id`, `product_id`) REFERENCES `products`(`company_id`, `id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `inventory_units` ADD CONSTRAINT `inventory_units_company_id_branch_id_fkey` FOREIGN KEY (`company_id`, `branch_id`) REFERENCES `branches`(`company_id`, `id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `inventory_units` ADD CONSTRAINT `inventory_units_purchase_item_id_fkey` FOREIGN KEY (`purchase_item_id`) REFERENCES `purchase_items`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `inventory_units` ADD CONSTRAINT `inventory_units_created_by_id_fkey` FOREIGN KEY (`created_by_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `inventory_movements` ADD CONSTRAINT `inventory_movements_company_id_fkey` FOREIGN KEY (`company_id`) REFERENCES `companies`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `inventory_movements` ADD CONSTRAINT `inventory_movements_company_id_product_id_fkey` FOREIGN KEY (`company_id`, `product_id`) REFERENCES `products`(`company_id`, `id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `inventory_movements` ADD CONSTRAINT `inventory_movements_company_id_branch_id_fkey` FOREIGN KEY (`company_id`, `branch_id`) REFERENCES `branches`(`company_id`, `id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `inventory_movements` ADD CONSTRAINT `inventory_movements_company_id_unit_id_fkey` FOREIGN KEY (`company_id`, `unit_id`) REFERENCES `inventory_units`(`company_id`, `id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `inventory_movements` ADD CONSTRAINT `inventory_movements_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `inventory_counts` ADD CONSTRAINT `inventory_counts_company_id_fkey` FOREIGN KEY (`company_id`) REFERENCES `companies`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `inventory_counts` ADD CONSTRAINT `inventory_counts_company_id_branch_id_fkey` FOREIGN KEY (`company_id`, `branch_id`) REFERENCES `branches`(`company_id`, `id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `inventory_counts` ADD CONSTRAINT `inventory_counts_started_by_id_fkey` FOREIGN KEY (`started_by_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `inventory_counts` ADD CONSTRAINT `inventory_counts_closed_by_id_fkey` FOREIGN KEY (`closed_by_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `inventory_count_scans` ADD CONSTRAINT `inventory_count_scans_company_id_count_id_fkey` FOREIGN KEY (`company_id`, `count_id`) REFERENCES `inventory_counts`(`company_id`, `id`) ON DELETE CASCADE ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `inventory_count_scans` ADD CONSTRAINT `inventory_count_scans_company_id_unit_id_fkey` FOREIGN KEY (`company_id`, `unit_id`) REFERENCES `inventory_units`(`company_id`, `id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `inventory_count_scans` ADD CONSTRAINT `inventory_count_scans_scanned_by_id_fkey` FOREIGN KEY (`scanned_by_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `inventory_count_items` ADD CONSTRAINT `inventory_count_items_company_id_count_id_fkey` FOREIGN KEY (`company_id`, `count_id`) REFERENCES `inventory_counts`(`company_id`, `id`) ON DELETE CASCADE ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `inventory_count_items` ADD CONSTRAINT `inventory_count_items_company_id_product_id_fkey` FOREIGN KEY (`company_id`, `product_id`) REFERENCES `products`(`company_id`, `id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `suppliers` ADD CONSTRAINT `suppliers_company_id_fkey` FOREIGN KEY (`company_id`) REFERENCES `companies`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `purchases` ADD CONSTRAINT `purchases_company_id_fkey` FOREIGN KEY (`company_id`) REFERENCES `companies`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `purchases` ADD CONSTRAINT `purchases_company_id_supplier_id_fkey` FOREIGN KEY (`company_id`, `supplier_id`) REFERENCES `suppliers`(`company_id`, `id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `purchases` ADD CONSTRAINT `purchases_company_id_branch_id_fkey` FOREIGN KEY (`company_id`, `branch_id`) REFERENCES `branches`(`company_id`, `id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `purchases` ADD CONSTRAINT `purchases_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `purchase_items` ADD CONSTRAINT `purchase_items_purchase_id_fkey` FOREIGN KEY (`purchase_id`) REFERENCES `purchases`(`id`) ON DELETE CASCADE ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `purchase_items` ADD CONSTRAINT `purchase_items_product_id_fkey` FOREIGN KEY (`product_id`) REFERENCES `products`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `customers` ADD CONSTRAINT `customers_company_id_fkey` FOREIGN KEY (`company_id`) REFERENCES `companies`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `sales` ADD CONSTRAINT `sales_company_id_fkey` FOREIGN KEY (`company_id`) REFERENCES `companies`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `sales` ADD CONSTRAINT `sales_company_id_customer_id_fkey` FOREIGN KEY (`company_id`, `customer_id`) REFERENCES `customers`(`company_id`, `id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `sales` ADD CONSTRAINT `sales_company_id_branch_id_fkey` FOREIGN KEY (`company_id`, `branch_id`) REFERENCES `branches`(`company_id`, `id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `sales` ADD CONSTRAINT `sales_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `sale_items` ADD CONSTRAINT `sale_items_sale_id_fkey` FOREIGN KEY (`sale_id`) REFERENCES `sales`(`id`) ON DELETE CASCADE ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `sale_items` ADD CONSTRAINT `sale_items_product_id_fkey` FOREIGN KEY (`product_id`) REFERENCES `products`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `sale_item_units` ADD CONSTRAINT `sale_item_units_sale_item_id_fkey` FOREIGN KEY (`sale_item_id`) REFERENCES `sale_items`(`id`) ON DELETE CASCADE ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `sale_item_units` ADD CONSTRAINT `sale_item_units_company_id_unit_id_fkey` FOREIGN KEY (`company_id`, `unit_id`) REFERENCES `inventory_units`(`company_id`, `id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `sale_trade_ins` ADD CONSTRAINT `sale_trade_ins_company_id_fkey` FOREIGN KEY (`company_id`) REFERENCES `companies`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `sale_trade_ins` ADD CONSTRAINT `sale_trade_ins_company_id_sale_id_fkey` FOREIGN KEY (`company_id`, `sale_id`) REFERENCES `sales`(`company_id`, `id`) ON DELETE CASCADE ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `sale_trade_ins` ADD CONSTRAINT `sale_trade_ins_company_id_product_id_fkey` FOREIGN KEY (`company_id`, `product_id`) REFERENCES `products`(`company_id`, `id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `sale_trade_ins` ADD CONSTRAINT `sale_trade_ins_company_id_unit_id_fkey` FOREIGN KEY (`company_id`, `unit_id`) REFERENCES `inventory_units`(`company_id`, `id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `payments` ADD CONSTRAINT `payments_sale_id_fkey` FOREIGN KEY (`sale_id`) REFERENCES `sales`(`id`) ON DELETE CASCADE ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `payments` ADD CONSTRAINT `payments_payment_method_id_fkey` FOREIGN KEY (`payment_method_id`) REFERENCES `payment_methods`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;
