ALTER TABLE published_home_config DROP PRIMARY KEY, ADD PRIMARY KEY(site_id,id);
ALTER TABLE published_channel DROP PRIMARY KEY, ADD PRIMARY KEY(site_id,id);
ALTER TABLE published_promo_link DROP PRIMARY KEY, ADD PRIMARY KEY(site_id,id);
ALTER TABLE published_site_drama DROP PRIMARY KEY, ADD PRIMARY KEY(site_id,id);
