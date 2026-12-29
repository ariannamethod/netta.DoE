PYTHON ?= python3
NODE ?= node
NOTORCH_ROOT ?= deps/notorch
export NOTORCH_ROOT
CFLAGS ?= -O2 -std=c11
SOFLAGS = $(if $(filter Darwin,$(shell uname -s)),-dynamiclib,-shared)
NT_FLAGS = $(CFLAGS) -I$(NOTORCH_ROOT) -fPIC -pthread
.PHONY: all deps test test-snapshots test-full train train-numpy test-parity reference html test-browser
all: build/doe-vote build/libdoe.so

deps:
	git submodule update --init deps/notorch deps/aml

build:
	mkdir -p $@

build/notorch.o: $(NOTORCH_ROOT)/notorch.c $(wildcard $(NOTORCH_ROOT)/*.h) | build
	$(CC) $(NT_FLAGS) -c $< -o $@

build/doe-vote: native/experts.c build/notorch.o
	$(CC) $(NT_FLAGS) -DDOE_CLI $^ -lm -o $@

build/libdoe.so: native/experts.c native/refit.c $(NOTORCH_ROOT)/gguf.c build/notorch.o
	$(CC) $(NT_FLAGS) -D_DEFAULT_SOURCE $(SOFLAGS) $^ -lm -o $@

test: all
	$(PYTHON) -S test_native.py
	$(NODE) test-runtime.js
	$(NODE) test-memory.js
	$(NODE) test-external.js

test-parity: test
	$(PYTHON) test_training.py

test-snapshots: test
	$(NODE) dialogue-test.js
	$(NODE) test-votes.js
	$(NODE) test-trace.js
	@for id in 0001 0002; do SNAPSHOT=$$id $(NODE) tests.js > build/probes-$$id.json || exit 1; done

test-full: test-snapshots
	@for id in 0001 0002; do SNAPSHOT=$$id $(NODE) verify.js > build/replay-$$id.json || exit 1; done

DIGEST = $(if $(SHA256),--sha256 "$(SHA256)")

train: all
	$(PYTHON) -S train.py "$(CORPUS)" $(DIGEST)

train-numpy: all
	$(PYTHON) train.py "$(CORPUS)" --numpy $(DIGEST)

reference:
	$(PYTHON) train.py "$(CORPUS)" --reference $(DIGEST)

html:
	$(PYTHON) export.py

test-browser: html
	$(PYTHON) browser-test.py

# Optional paired 64-play experiment. Only leo-source downloads a file.
.PHONY: leo-source fork-worker fork-test
leo-source: | build
	$(PYTHON) -S fork/build.py --fetch

fork-worker: all leo-source
	$(PYTHON) -S fork/build.py build/fork-worker --native build/libdoe.so

fork-test: fork-worker
	$(PYTHON) -S fork/test_roster.py
	@set -e; dir=$$(mktemp -d build/fork-test.XXXXXX); trap 'rm -rf "$$dir"' EXIT; \
	$(PYTHON) -S fork/train.py 0002.amwf "$$dir/public-8.amwf"; \
	DOE_NATIVE=build/libdoe.so $(NODE) fork/test.cjs "$$dir/public-8.amwf" 0002.amwf; \
	$(NODE) fork/beacon.cjs build/fork-worker "$$dir/public-8.amwf" 1; \
	$(NODE) fork/test-stream.cjs build/fork-worker "$$dir/public-8.amwf"; \
	$(NODE) fork/test-choice.cjs build/fork-worker "$$dir/public-8.amwf"
