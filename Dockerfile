FROM apify/actor-node:20

# Install dependencies first so Docker layer caching keeps rebuilds fast.
COPY package*.json ./

RUN npm --quiet set progress=false \
 && npm install --omit=dev --no-optional --no-audit --no-fund \
 && echo "Installed NPM packages:" \
 && (npm list --omit=dev --all || true) \
 && echo "Node.js version:" \
 && node --version \
 && echo "NPM version:" \
 && npm --version \
 && rm -rf ~/.npm

# Copy the rest of the Actor source.
COPY . ./

CMD ["npm", "start", "--silent"]
