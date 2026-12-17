'use strict';
const {promisify} = require('util');
const {Annotation,
    jsonEncoder: {JSON_V2}} = require('zipkin');

const OPERATION_CREATE = 'CREATE',
      OPERATION_DELETE = 'DELETE';

// Estado inicial por usuario (se siembra la primera vez que entra)
const buildDefaultTodoData = () => ({
    items: {
        '1': { id: 1, content: "Create new todo" },
        '2': { id: 2, content: "Update me" },
        '3': { id: 3, content: "Delete example ones" }
    },
    lastInsertedID: 3
});

class TodoController {
    constructor({tracer, redisClient, logChannel}) {
        this._tracer = tracer;
        this._redisClient = redisClient;
        this._logChannel = logChannel;
        // node_redis v2 usa callbacks: los promisificamos para usar async/await
        this._redisGet = promisify(redisClient.get).bind(redisClient);
        this._redisSet = promisify(redisClient.set).bind(redisClient);
    }

    async list (req, res) {
        try {
            const data = await this._getTodoData(req.user.username)
            res.json(data.items)
        } catch (err) {
            console.error('todos list error:', err.message)
            res.status(500).json({ message: 'could not read todos' })
        }
    }

    async create (req, res) {
        try {
            const data = await this._getTodoData(req.user.username)
            const todo = {
                content: req.body.content,
                id: data.lastInsertedID
            }
            data.items[data.lastInsertedID] = todo

            data.lastInsertedID++
            await this._setTodoData(req.user.username, data)

            this._logOperation(OPERATION_CREATE, req.user.username, todo.id)

            res.json(todo)
        } catch (err) {
            console.error('todos create error:', err.message)
            res.status(500).json({ message: 'could not create todo' })
        }
    }

    async delete (req, res) {
        try {
            const data = await this._getTodoData(req.user.username)
            const id = req.params.taskId
            delete data.items[id]
            await this._setTodoData(req.user.username, data)

            this._logOperation(OPERATION_DELETE, req.user.username, id)

            res.status(204)
            res.send()
        } catch (err) {
            console.error('todos delete error:', err.message)
            res.status(500).json({ message: 'could not delete todo' })
        }
    }

    _logOperation (opName, username, todoId) {
        this._tracer.scoped(() => {
            const traceId = this._tracer.id;
            this._redisClient.publish(this._logChannel, JSON.stringify({
                zipkinSpan: traceId,
                opName: opName,
                username: username,
                todoId: todoId,
            }))
        })
    }

    // Clave por usuario en Redis (namespaced para evitar colisiones con la cola de logs)
    _key (userID) {
        return 'todos:' + userID
    }

    async _getTodoData (userID) {
        const raw = await this._redisGet(this._key(userID))
        if (raw == null) {
            const data = buildDefaultTodoData()
            await this._setTodoData(userID, data)
            return data
        }
        return JSON.parse(raw)
    }

    async _setTodoData (userID, data) {
        await this._redisSet(this._key(userID), JSON.stringify(data))
    }
}

module.exports = TodoController
