-- Store the customer's optional RTN for invoices that need it.
ALTER TABLE customers
  ADD COLUMN rtn VARCHAR(30) NULL AFTER identity_document;
