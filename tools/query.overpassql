[out:json][timeout:180][bbox:52.2495,10.5075,52.2785,10.5415];
(
  way["highway"];
  way["railway"~"^(rail|tram)$"];
  way["waterway"];
  way["natural"~"^(water|wood|scrub)$"];
  relation["natural"~"^(water|wood)$"];
  way["leisure"~"^(park|garden|pitch|playground)$"];
  relation["leisure"~"^(park|garden)$"];
  way["landuse"~"^(grass|forest|meadow|cemetery|recreation_ground|allotments|village_green|basin|reservoir)$"];
  relation["landuse"~"^(grass|forest|meadow|cemetery|allotments)$"];
  way["place"="square"];
  way["area:highway"];
  node["natural"="tree"];
  way["natural"="tree_row"];
  nwr["name"~"Schloss|Rathaus|Altgebäude|Dom |Dankwarderode|Burglöwe|Rizzi|Gewandhaus|Martini"];
);
out geom;
