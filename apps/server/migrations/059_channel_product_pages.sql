SET SESSION group_concat_max_len=1000000;
UPDATE channel c SET product_pages=JSON_OBJECT(
 'all',JSON_OBJECT('order',c.product_ids,'defaultProductId',IF(c.recommended_product_id IS NOT NULL AND JSON_CONTAINS(c.product_ids,JSON_QUOTE(CAST(c.recommended_product_id AS CHAR))),CAST(c.recommended_product_id AS CHAR),NULL)),
 'member',JSON_OBJECT('order',COALESCE((SELECT CAST(CONCAT('[',GROUP_CONCAT(JSON_QUOTE(t.product_id) ORDER BY t.position SEPARATOR ','),']') AS JSON) FROM JSON_TABLE(c.product_ids,'$[*]' COLUMNS(product_id VARCHAR(20) PATH '$',position FOR ORDINALITY)) t JOIN product p ON p.id=t.product_id WHERE p.kind='member'),JSON_ARRAY()),'defaultProductId',IF(c.recommended_product_id IS NOT NULL AND JSON_CONTAINS(c.product_ids,JSON_QUOTE(CAST(c.recommended_product_id AS CHAR))) AND EXISTS(SELECT 1 FROM product p WHERE p.id=c.recommended_product_id AND p.kind='member'),CAST(c.recommended_product_id AS CHAR),NULL)))
 WHERE c.product_pages IS NULL AND c.product_ids IS NOT NULL;
UPDATE channel SET recommended_product_id=NULL,paywall_title=NULL;

UPDATE published_channel c SET product_pages=JSON_OBJECT(
 'all',JSON_OBJECT('order',c.product_ids,'defaultProductId',IF(c.recommended_product_id IS NOT NULL AND JSON_CONTAINS(c.product_ids,JSON_QUOTE(CAST(c.recommended_product_id AS CHAR))),CAST(c.recommended_product_id AS CHAR),NULL)),
 'member',JSON_OBJECT('order',COALESCE((SELECT CAST(CONCAT('[',GROUP_CONCAT(JSON_QUOTE(t.product_id) ORDER BY t.position SEPARATOR ','),']') AS JSON) FROM JSON_TABLE(c.product_ids,'$[*]' COLUMNS(product_id VARCHAR(20) PATH '$',position FOR ORDINALITY)) t JOIN product p ON p.id=t.product_id WHERE p.kind='member'),JSON_ARRAY()),'defaultProductId',IF(c.recommended_product_id IS NOT NULL AND JSON_CONTAINS(c.product_ids,JSON_QUOTE(CAST(c.recommended_product_id AS CHAR))) AND EXISTS(SELECT 1 FROM product p WHERE p.id=c.recommended_product_id AND p.kind='member'),CAST(c.recommended_product_id AS CHAR),NULL)))
 WHERE c.product_pages IS NULL AND c.product_ids IS NOT NULL;
UPDATE published_channel SET recommended_product_id=NULL,paywall_title=NULL;
