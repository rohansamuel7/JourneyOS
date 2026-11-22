from collections.abc import Iterable

import networkx as nx


def build_projection(
    nodes: Iterable[tuple[str, str]],
    relationships: Iterable[tuple[str, str, str]],
) -> nx.MultiDiGraph:
    """Project already-scoped records; scope retrieval belongs to later milestones."""
    graph = nx.MultiDiGraph()
    for identifier, kind in nodes:
        graph.add_node(identifier, kind=kind)
        if graph.number_of_nodes() > 50:
            raise ValueError("Context exceeds the 50-node limit.")
    for source, target, kind in relationships:
        if source not in graph or target not in graph:
            raise ValueError("Relationship references an absent context node.")
        graph.add_edge(source, target, kind=kind)
        if graph.number_of_edges() > 100:
            raise ValueError("Context exceeds the 100-edge limit.")
    return graph
