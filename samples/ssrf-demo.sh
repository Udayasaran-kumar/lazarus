#!/bin/sh
# Ask the live Lazarus checker to fetch a local address and the cloud-metadata address.
# Both must come back "ssrf_blocked" without any connection being made.
curl -s https://lazarus-bice.vercel.app/api/check \
  -H 'content-type: application/json' \
  -d '{"urls":["http://localhost/","http://169.254.169.254/latest/meta-data/"]}' | python3 -m json.tool
