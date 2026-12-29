"""NumPy reference for the original two checkpoints and gradient tests."""
import numpy as np

def softmax(x):
    y=np.exp(x-x.max(-1,keepdims=True))
    return y/y.sum(-1,keepdims=True)

# Rank-16 tanh proposals and a learned softmax vote inspired by MicroParliament.
# The scalar proposal evaluates a whole turn. No generation runtime or mutable state.
def forward(x,p,mask=None):
    w,b,v,r,g,c=p
    h=np.tanh((x@w).reshape(len(x),len(c),16)+b)
    u=(h*v).sum(-1)
    l=(h*r).sum(-1)+x@g+c
    if mask is not None: l[:,mask]=-1e8
    gates=softmax(l)
    y=(gates*u).sum(-1)
    return y,(h,u,gates)

def loss_gradient(p, x):
    groups, k, _ = x.shape
    z = x.reshape(-1, 24)
    y, (h, u, g) = forward(z, p)
    probs = softmax(y.reshape(groups, k))
    loss = -np.log(probs[:, 0]).mean()
    probs[:, 0] -= 1
    d = probs.reshape(-1, 1) / groups
    du = d * g
    dl = du * (u - y[:, None])
    dh = (du[:, :, None] * p[2] + dl[:, :, None] * p[3]) * (1 - h*h)
    return float(loss), [z.T @ dh.reshape(len(z), -1), dh.sum(0),
        (du[:, :, None]*h).sum(0), (dl[:, :, None]*h).sum(0), z.T @ dl, dl.sum(0)]


def score(params, x):
    y, (_, proposals, gates) = forward(x, params)
    return np.column_stack((y, gates, proposals))
