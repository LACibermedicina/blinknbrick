# Ambiente dos testes da API: definido antes de qualquer import de main/market (eles leem o ambiente ao carregar).
import os

os.environ.setdefault("JWT_SECRET", "segredo-de-teste-" + "x" * 32)
os.environ["AGORA_APP_ID"] = "970ca35de60c44645bbae8a215061b33"
os.environ["AGORA_APP_CERTIFICATE"] = "5cfd2fd1755d40ecb72977518be15d3b"
os.environ["ADMIN_EMAIL"] = "admin-testes@exemplo.com"
os.environ["STRIPE_WEBHOOK_SECRET"] = "whsec_teste"
os.environ["CREDIT_PACKS"] = "20:2000,50:4800"
os.environ["CATALOG_AUTO_IMPORT"] = "0"
