const path = require("path");
const dotenv = require("dotenv");

const environment = process.env.NODE_ENV || "development";
if (!["development", "test", "production"].includes(environment)) {
  throw new Error("Unsupported NODE_ENV");
}
process.env.NODE_ENV = environment;

const root = path.resolve(__dirname, "../..");
const files = environment === "development"
  ? [
    ...(process.env.ENV_LOCAL === "true" ? [".env.local"] : []),
    ".env.development",
    ".env",
  ]
  : [`.env.${environment}`];

dotenv.config({ path: files.map((file) => path.join(root, file)), quiet: true });

const isSslEnabled = process.env.DB_SSL === "true";

const sslOptions = isSslEnabled
  ? {
      dialectOptions: {
        ssl: {
          require: true,
          rejectUnauthorized: false,
        },
      },
    }
  : {};

module.exports = {
  development: {
    username: process.env.DB_USER || "postgres",
    password: process.env.DB_PASSWORD || "admin",
    database: process.env.DB_NAME || "orange-lms-server",
    host: process.env.DB_HOST || "127.0.0.1",
    port: process.env.DB_PORT || 1000,
    dialect: "postgres",
    logging: false,
    ...sslOptions,
  },
  test: {
    username: process.env.DB_USER || "postgres",
    password: process.env.DB_PASSWORD || "admin",
    database: process.env.DB_NAME_TEST || "orange-lms-server-test",
    host: process.env.DB_HOST || "127.0.0.1",
    port: process.env.DB_PORT || 1000,
    dialect: "postgres",
    logging: false,
    ...sslOptions,
  },
  production: {
    use_env_variable: "DATABASE_URL",
    dialect: "postgres",
    logging: false,
    dialectOptions: {
      ssl: {
        require: true,
        rejectUnauthorized: false,
      },
    },
  },
};
