'use strict';
const express = require('express')
const bodyParser = require("body-parser")
const jwt = require('express-jwt')

const ZIPKIN_URL = process.env.ZIPKIN_URL || 'http://127.0.0.1:9411/api/v2/spans';
const {Tracer, 
  BatchRecorder,
  jsonEncoder: {JSON_V2}} = require('zipkin');
  const CLSContext = require('zipkin-context-cls');  
const {HttpLogger} = require('zipkin-transport-http');
const zipkinMiddleware = require('zipkin-instrumentation-express').expressMiddleware;

const logChannel = process.env.REDIS_CHANNEL || 'log_channel';
// TLS configurable por entorno: desactivado en local, activable en prod (REDIS_TLS=true)
const redisUseTls = (process.env.REDIS_TLS || 'false').toLowerCase() === 'true';
const redisOptions = {
  host: process.env.REDIS_HOST || 'localhost',
  port: process.env.REDIS_PORT || 6379,
  retry_strategy: function (options) {
      // Redis es ahora el almacen de TODOs: reconectar SIEMPRE con backoff.
      // Devolver un Error o undefined haria que node_redis abandone la reconexion;
      // los comandos emitidos mientras reconecta se encolan (offline queue) y se
      // ejecutan al volver. Resiliencia necesaria ante reinicios de Redis y en Kubernetes.
      return Math.min(options.attempt * 100, 3000);
  }
};
// Solo enviar AUTH si hay password (Redis local corre sin auth)
if (process.env.REDIS_PASSWORD) {
  redisOptions.password = process.env.REDIS_PASSWORD;
}
if (redisUseTls) {
  redisOptions.tls = { rejectUnauthorized: true };
}
const redisClient = require("redis").createClient(redisOptions);
redisClient.on('error', function (err) {
  console.error('Redis error:', err.message);
});
const port = process.env.TODO_API_PORT || 8082
const jwtSecret = process.env.JWT_SECRET || "foo"

const app = express()

// tracing
const ctxImpl = new CLSContext('zipkin');
const recorder = new  BatchRecorder({
  logger: new HttpLogger({
    endpoint: ZIPKIN_URL,
    jsonEncoder: JSON_V2
  })
});
const localServiceName = 'todos-api';
const tracer = new Tracer({ctxImpl, recorder, localServiceName});


app.use(jwt({ secret: jwtSecret }))
app.use(zipkinMiddleware({tracer}));
app.use(function (err, req, res, next) {
  if (err.name === 'UnauthorizedError') {
    res.status(401).send({ message: 'invalid token' })
  }
})
app.use(bodyParser.urlencoded({ extended: false }))
app.use(bodyParser.json())

const routes = require('./routes')
routes(app, {tracer, redisClient, logChannel})

app.listen(port, function () {
  console.log('todo list RESTful API server started on: ' + port)
})
