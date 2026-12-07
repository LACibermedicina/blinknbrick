.PHONY: dev up down logs test vendor
dev:  ## local em http://localhost:8090 (ou na APP_PORT do .env), sem TLS
	@test -f .env || cp .env.example .env
	@mkdir -p runtime/nginx
	@bash scripts/vendor.sh
	@sed "s/__DOMAIN__/localhost/g" nginx/site.conf > runtime/nginx/default.conf
	docker compose up -d --build
up:
	bash scripts/deploy.sh
down:
	docker compose down
logs:
	docker compose logs -f --tail=100
vendor:  ## baixa three.js e o SDK da Agora para frontend/vendor
	bash scripts/vendor.sh
test:  ## testes da API (pytest) e do front (node --test)
	cd backend && python3 -m pytest -q tests
	node --test tests/*.test.js
