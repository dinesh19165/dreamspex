ALTER TABLE orders
    ADD COLUMN payment_expires_at DATETIME(6) NULL,
    ADD KEY ix_orders_payment_expiry (status, payment_status, payment_expires_at);

UPDATE orders o
SET o.payment_expires_at = DATE_ADD(
        COALESCE(
            (SELECT MIN(p.created_at) FROM payments p WHERE p.order_id = o.id),
            o.created_at
        ),
        INTERVAL 15 MINUTE
    )
WHERE o.status = 'PENDING_PAYMENT'
  AND o.payment_expires_at IS NULL;
