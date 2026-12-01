-- ============================================================================
--  Restricciones de integridad (CHECK) que Prisma no expresa en schema.prisma.
--  Requiere MySQL 8.0.16+.
-- ============================================================================

-- ─── Plataforma y compañías ─────────────────────────────────────────────────
ALTER TABLE `companies`
    ADD CONSTRAINT `chk_companies_default_tax_rate` CHECK (`default_tax_rate` BETWEEN 0 AND 1);

ALTER TABLE `company_sequences`
    ADD CONSTRAINT `chk_company_sequences_next_value` CHECK (`next_value` > 0);

-- ─── Acceso, usuarios e invitaciones ────────────────────────────────────────
-- SUPER_ADMIN no tiene compañía ni sucursal; usuarios de compañía siempre
-- tienen company_id y company_role; EMPLOYEE siempre tiene una sucursal y
-- OWNER no está atado a una sucursal específica.
ALTER TABLE `users`
    ADD CONSTRAINT `chk_users_role_consistency` CHECK (
        (
            `platform_role` = 'SUPER_ADMIN'
            AND `company_id` IS NULL
            AND `company_role` IS NULL
            AND `branch_id` IS NULL
        )
        OR (
            `platform_role` IS NULL
            AND `company_id` IS NOT NULL
            AND `company_role` IS NOT NULL
        )
    ),
    ADD CONSTRAINT `chk_users_branch_by_role` CHECK (
        `company_role` IS NULL
        OR (`company_role` = 'EMPLOYEE' AND `branch_id` IS NOT NULL)
        OR (`company_role` = 'OWNER' AND `branch_id` IS NULL)
    );

ALTER TABLE `company_invitations`
    ADD CONSTRAINT `chk_invitations_branch_by_role` CHECK (
        (`role` = 'EMPLOYEE' AND `branch_id` IS NOT NULL)
        OR (`role` = 'OWNER' AND `branch_id` IS NULL)
    ),
    ADD CONSTRAINT `chk_invitations_expires_after_created` CHECK (`expires_at` > `created_at`);

-- ─── Catálogo ───────────────────────────────────────────────────────────────
ALTER TABLE `products`
    ADD CONSTRAINT `chk_products_prices`   CHECK (`cost_price` >= 0 AND `sale_price` >= 0),
    ADD CONSTRAINT `chk_products_tax_rate` CHECK (`tax_rate` BETWEEN 0 AND 1),
    ADD CONSTRAINT `chk_products_trade_in` CHECK (
        `trade_in_value` IS NULL
        OR (`condition` = 'USED' AND `trade_in_value` >= 0)
    );

-- ─── Inventario, trazabilidad QR y conteos físicos ──────────────────────────
ALTER TABLE `stock`
    ADD CONSTRAINT `chk_stock_quantity_non_negative`  CHECK (`quantity` >= 0),
    ADD CONSTRAINT `chk_stock_min_stock_non_negative` CHECK (`min_stock` >= 0);

ALTER TABLE `inventory_units`
    ADD CONSTRAINT `chk_inventory_units_cost` CHECK (`unit_cost` >= 0);

ALTER TABLE `inventory_movements`
    ADD CONSTRAINT `chk_movements_quantity_not_zero` CHECK (`quantity` <> 0),
    ADD CONSTRAINT `chk_movements_balance`           CHECK (`stock_after` = `stock_before` + `quantity`),
    ADD CONSTRAINT `chk_movements_unit_qty`          CHECK (`unit_id` IS NULL OR ABS(`quantity`) = 1),
    ADD CONSTRAINT `chk_movements_direction`         CHECK (
        (
            `type` IN (
                'PURCHASE_IN',
                'SALE_CANCEL_IN',
                'RETURN_IN',
                'TRADE_IN_IN',
                'ADJUSTMENT_IN',
                'TRANSFER_IN'
            )
            AND `quantity` > 0
        )
        OR (
            `type` IN (
                'SALE_OUT',
                'TRADE_IN_CANCEL_OUT',
                'ADJUSTMENT_OUT',
                'TRANSFER_OUT'
            )
            AND `quantity` < 0
        )
    );

ALTER TABLE `inventory_count_items`
    ADD CONSTRAINT `chk_count_items_quantities` CHECK (`expected_qty` >= 0 AND `counted_qty` >= 0);

-- ─── Compras ────────────────────────────────────────────────────────────────
ALTER TABLE `purchases`
    ADD CONSTRAINT `chk_purchases_amounts` CHECK (`subtotal` >= 0 AND `tax` >= 0 AND `total` >= 0);

ALTER TABLE `purchase_items`
    ADD CONSTRAINT `chk_purchase_items_quantity` CHECK (`quantity` > 0),
    ADD CONSTRAINT `chk_purchase_items_amounts`  CHECK (
        `unit_cost` >= 0 AND `subtotal` >= 0 AND `tax_rate` BETWEEN 0 AND 1
    );

-- ─── Ventas y artículos usados a cuenta ─────────────────────────────────────
ALTER TABLE `sales`
    ADD CONSTRAINT `chk_sales_amounts` CHECK (
        `subtotal` >= 0
        AND `discount` >= 0
        AND `trade_in_total` >= 0
        AND `tax` >= 0
        AND `total` >= 0
    ),
    ADD CONSTRAINT `chk_sales_trade_in_discount` CHECK (
        `trade_in_total` <= `discount`
        AND `discount` <= `subtotal`
    );

ALTER TABLE `sale_items`
    ADD CONSTRAINT `chk_sale_items_quantity` CHECK (`quantity` > 0),
    ADD CONSTRAINT `chk_sale_items_amounts`  CHECK (
        `unit_price` >= 0
        AND `unit_cost` >= 0
        AND `discount` >= 0
        AND `taxable_amount` >= 0
        AND `tax_amount` >= 0
        AND `subtotal` >= 0
        AND `tax_rate` BETWEEN 0 AND 1
    ),
    ADD CONSTRAINT `chk_sale_items_tax_sum` CHECK (`taxable_amount` + `tax_amount` = `subtotal`);

ALTER TABLE `sale_trade_ins`
    ADD CONSTRAINT `chk_sale_trade_ins_amounts` CHECK (
        `quantity` > 0
        AND `unit_value` >= 0
        AND `total_value` = ROUND(`quantity` * `unit_value`, 2)
    );

ALTER TABLE `payments`
    ADD CONSTRAINT `chk_payments_amount_positive` CHECK (`amount` > 0);
