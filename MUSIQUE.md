# Musique · PhilD

Cette copie part de `034849d`, dernier état de travail du Bazar au début de l’intervention. Elle contient aussi les deux correctifs locaux déjà prêts pour le Stock mobile et la lecture des quantités dans les recettes. Le point de retour en ligne constaté est `541af84`.

## Aperçu sur cet ordinateur

Le serveur de test écoute uniquement sur `127.0.0.1`. Il utilise une copie de la sauvegarde du Bazar et des comptes locaux de prévisualisation. Aucun appel n’est envoyé au Supabase familial. Utiliser une adresse de forme valide dans le formulaire et le code propriétaire ou membre stocké dans `acces.txt`.

```powershell
node tools/music-preview.mjs "<dossier privé hors du dépôt>" "<dossier des MP3 et de la pochette>" "<copie du Bazar.json>" 4194 "<titre de l’album privé>"
```

L’aperçu amorce l’album privé à partir des titres ID3 des MP3 fournis. Les fichiers d’origine restent dans leur dossier, en lecture seule. La date n’est pas estimée et seuls les médias dont l’association est connue sont affichés. Les cinq albums publics seront importés à partir de leurs originaux. Les clips et les paroles s’ajoutent titre par titre depuis l’éditeur. Pour exporter un album, utiliser le JSON et les téléchargements proposés sur la même page.

## Organisations et projet

Le projet familial reste dans **Le Bazar Organisé**. Le projet de test Musique a été transféré dans **PhilD**, sa propre organisation Supabase gratuite. Les deux tableaux de bord comptent un seul projet Free. Chacun bénéficie de 1 Go de stockage et de 5 Go de transfert sans cache plus 5 Go avec cache. L’onglet utilise la session existante du Bazar via `music/cloud.mjs`. La passerelle PhilD vérifie auprès du Bazar le jeton et l’appartenance au foyer. Les fichiers et le catalogue sont servis depuis PhilD, via des liens temporaires. Le foyer partage la discothèque. Le statut privé indique qu’un album reste destiné au Bazar et ne doit pas être repris sur un site public.

## Préparation de la mise en ligne

1. Vérifier la capacité de PhilD. Le raccordement familial utilise `supabase/music-family.sql` et la fonction `phild-famille`, installés dans PhilD. Le compte technique PhilD ne peut pas se connecter directement. Aucun compte ou e-mail PhilD individuel n’est nécessaire.
2. La migration `supabase/music.sql` et les envois réels ont été testés sur le projet de test. L’envoi par blocs, la lecture audio et vidéo et le refus d’accès ont été vérifiés. Après le transfert, les tests de lecture et de déconnexion ont été refaits dans l’ancienne configuration PhilD. La passerelle familiale refuse les appels anonymes et les comptes PhilD sans session Bazar. Un transfert signé a été vérifié avec un fichier témoin. Les fichiers d’un import interrompu sont repris un à un. Le parcours connecté avec le véritable foyer et l’import de l’album restent à valider avant publication. Le SQL crée trois tables et un bucket privé dédié. Les RPC contrôlent les versions et enregistrent l’album et les pistes dans une seule transaction. Les liens signés expirent après deux minutes. Le contrôle périodique interroge uniquement la version visible par le compte, toutes les huit secondes quand Musique est au premier plan ou pendant la lecture. Il retire un album devenu inaccessible et interrompt sa lecture. Un lien déjà délivré reste valable jusqu’à son expiration.
3. Sur autorisation explicite, sauvegarder le code. Si le projet de test sert de projet final, conserver la migration déjà appliquée. Si un autre projet est choisi, y appliquer la migration additive. La passerelle relie les personnes déjà autorisées dans le Bazar à un catalogue PhilD distinct des données fictives de test. L’accès direct aux fichiers privés reste refusé.
4. Importer les fichiers d’origine et vérifier la lecture familiale et l’accès refusé. Pour l’import initial, ajouter les albums du plus ancien au plus récent, puis l’album privé. Toute création ultérieure passe en tête. L’export de l’aperçu est un format de transfert, pas une restauration de la base familiale.
5. Pour revenir en arrière, redéployer le commit stable. Les tables et le bucket Musique peuvent rester en place sans action sur le Bazar. Garder les fichiers remplacés tant qu’une procédure de récupération et de nettoyage séparée n’a pas été vérifiée. Aucune suppression dans Storage n’est accessible au lecteur.

## Préparer des copies plus légères

Installer FFmpeg ou indiquer son chemin dans la variable `PHILD_FFMPEG`, puis utiliser `node tools/music-prepare.mjs audio|video|cover source sortie`. Préparer les pistes en MP3 à 192 kbit/s si cela réduit le poids. Les pochettes sont réencodées en JPEG jusqu’à 1 200 pixels. Les clips utilisent MP4 H.264/AAC en 720p au maximum, avec démarrage progressif. Les originaux restent à leur emplacement. L’outil refuse d’écraser une copie de sortie existante et signale les clips dépassant 47 Mio. Préparer les fichiers avant l’import dans PhilD.

Les dix pistes et leur pochette passent de 96,7 à 55,1 Mo, avec des durées identiques à la précision mesurée. La pochette optimisée tient sous la limite d’import du Bazar. Aucun morceau réel n’a été envoyé pendant ces essais.

## Changer de stockage plus tard

Les pistes conservent une clé de fichier et l’export JSON l’associe aux albums et titres. Les URL signées sont temporaires. `music/storage.mjs` gère les envois et la lecture, et `music/service.mjs` permet d’injecter une autre implémentation sans toucher au lecteur. Pour migrer, copier les objets et vérifier leur contenu, remplacer côté serveur la validation d’existence et le contrôle d’accès aujourd’hui liés au bucket Supabase, puis brancher l’adaptateur du nouveau stockage. Tester les droits du compte et la lecture partielle avant la bascule. Conserver les anciens fichiers jusqu’à la validation du retour arrière.


- [Limites de taille Supabase](https://supabase.com/docs/guides/storage/uploads/file-limits)
- [Tarifs et quotas Supabase](https://supabase.com/pricing)

## Vérifications reproductibles

- `node --test tests/*.test.mjs`
- `node tools/test-music-sql.mjs "<index.js de PGlite>"` applique la migration et vérifie les permissions dans un PostgreSQL isolé. Ce test n’utilise aucun compte Supabase réel.
- `node tools/test-music-browser.mjs "<dossier MP3>" "<copie du Bazar.json>" "<clip autorisé>" "<index.mjs de Playwright>"` vérifie la navigation, la lecture persistante, l’import, le clip, le rechargement et l’accès privé dans Edge, sur ordinateur et en émulation mobile.
