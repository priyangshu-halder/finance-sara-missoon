-- Expand business_settings.value from TEXT (64KB max) to LONGTEXT so base64-encoded company logos save without truncation or errors.
ALTER TABLE `business_settings` MODIFY `value` LONGTEXT NOT NULL;
