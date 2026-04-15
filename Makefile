BACKEND_DIR = backend
FRONTEND_DIR = frontend

.PHONY: install install-backend install-frontend run run-backend run-frontend

install: install-backend install-frontend

install-backend:
	cd $(BACKEND_DIR) && python3 -m pip install -r requirements.txt

install-frontend:
	cd $(FRONTEND_DIR) && npm install

run:
	@echo "Starting backend on :8000 and frontend on :3000..."
	@cd $(BACKEND_DIR) && python3 -m uvicorn main:app --reload --port 8000 &
	@cd $(FRONTEND_DIR) && npm run dev
	@wait

run-backend:
	cd $(BACKEND_DIR) && python3 -m uvicorn main:app --reload --port 8000

run-frontend:
	cd $(FRONTEND_DIR) && npm run dev
