UPDATE promo_link p LEFT JOIN episode e ON e.drama_id=p.drama_id AND e.episode_no=1
 SET p.episode_id=e.id,p.status=IF(p.drama_id IS NOT NULL AND e.id IS NULL,'inactive',p.status)
 WHERE p.type='miniapp';
UPDATE published_promo_link p LEFT JOIN episode e ON e.drama_id=p.drama_id AND e.episode_no=1
 SET p.episode_id=e.id,p.status=IF(p.drama_id IS NOT NULL AND e.id IS NULL,'inactive',p.status)
 WHERE p.type='miniapp';
