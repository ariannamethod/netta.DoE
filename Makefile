CFLAGS ?= -O2 -std=c11 -Wall -Wextra -Wpedantic
PYTHON ?= python3
SEED ?= 7
WORLD ?= deps/netta/netta.txt

.PHONY: all test speak census
all: build/mouth build/reader

build/mouth: deps/netta/netta_mouth.c
	mkdir -p build
	$(CC) $(CFLAGS) -o $@ $< -lm

build/reader: deps/netta/netta_mouth_check.c
	mkdir -p build
	$(CC) $(CFLAGS) -o $@ $< -lm

test: all
	$(PYTHON) -m unittest -v test_speech

speak: all
	@$(PYTHON) speech.py --world "$(WORLD)" --seed "$(SEED)"

census: all
	$(PYTHON) census.py
