#!/bin/bash
set -euo pipefail
helper='/Users/trainchiou/Documents/Games Without Mahjong/.tools/extend-helper-cli'
repo='516644466060.dkr.ecr.us-east-2.amazonaws.com/xsolla/justice/prod/extend/ext-936895-314916-rri3a/mahjong-match-service'
tag='friend-invites-20261229'
export AB_BASE_URL='https://936895-314916.gamingservices.xsolla.com'
export AB_NAMESPACE='936895-314916'
export AB_CLIENT_ID='48e995c374834297bcdd2219a85d1fe5'
export AB_CLIENT_SECRET
read -r -s -p 'Existing mahjong-extend-deployer Client Secret (hidden): ' AB_CLIENT_SECRET
printf '\n'
trap 'unset AB_CLIENT_SECRET AB_CLIENT_ID' EXIT
if [ -z "$AB_CLIENT_SECRET" ]; then echo 'A deployer secret is required.' >&2; exit 1; fi
"$helper" dockerlogin --namespace "$AB_NAMESPACE" --app mahjong-match-service --login
docker tag "mahjong-match-service:$tag" "$repo:$tag"
docker push "$repo:$tag"
"$helper" deploy-app --namespace "$AB_NAMESPACE" --app mahjong-match-service --image-tag "$tag" --wait
echo 'Eight-invite referral tracking and reward service deployment finished.'
