-- ============================================================================
--  Restricciones CHECK adicionales de Fase 1 (configuración de usados y
--  transferencias entre sucursales). Requiere MySQL 8.0.16+.
-- ============================================================================

ALTER TABLE `companies`
    ADD CONSTRAINT `chk_companies_max_trade_ins` CHECK (`max_trade_ins_per_sale` >= 0);

ALTER TABLE `inventory_transfers`
    ADD CONSTRAINT `chk_transfers_different_branches` CHECK (`from_branch_id` <> `to_branch_id`);

ALTER TABLE `inventory_transfer_items`
    ADD CONSTRAINT `chk_transfer_items_quantities` CHECK (
        `quantity_sent` > 0
        AND `quantity_received` >= 0
        AND `quantity_received` <= `quantity_sent`
    );
