PYTHON ?= python3
NODE ?= node
NOTORCH_ROOT ?= deps/notorch
CFLAGS ?= -O2 -std=c11
SOFLAGS = $(if $(filter Darwin,$(shell uname -s)),-dynamiclib,-shared)
NT_FLAGS = $(CFLAGS) -I$(NOTORCH_ROOT) -fPIC -pthread
.PHONY: all deps test test-snapshots test-full train reference html test-browser
all: build/doe-vote build/libdoe.so

deps:
	git submodule update --init deps/notorch deps/aml

build:
	mkdir -p $@

build/notorch.o: $(NOTORCH_ROOT)/notorch.c $(wildcard $(NOTORCH_ROOT)/*.h) | build
	$(CC) $(NT_FLAGS) -c $< -o $@

build/doe-vote: native/experts.c build/notorch.o
	$(CC) $(NT_FLAGS) -DDOE_CLI $^ -lm -o $@

build/libdoe.so: native/experts.c build/notorch.o
	$(CC) $(NT_FLAGS) $(SOFLAGS) $^ -lm -o $@

test: all
	$(PYTHON) test_training.py
	$(NODE) test-runtime.js

test-snapshots: test
	$(NODE) dialogue-test.js
	$(NODE) test-votes.js
	@for id in 0001 0002; do SNAPSHOT=$$id $(NODE) tests.js > build/probes-$$id.json || exit 1; done

test-full: test-snapshots
	@for id in 0001 0002; do SNAPSHOT=$$id $(NODE) verify.js > build/replay-$$id.json || exit 1; done

train: all
	$(PYTHON) train.py "$(CORPUS)"

reference:
	$(PYTHON) train.py "$(CORPUS)" --reference

html:
	$(PYTHON) export.py

test-browser: html
	$(PYTHON) browser-test.py
